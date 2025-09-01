#!/bin/bash
set -euo pipefail

echo "🌊 Deploying Trigger.dev Marketplace to DigitalOcean..."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Parse command line arguments
DEPLOYMENT_BRANCH="main"

show_help() {
    echo "Usage: $0 [options]"
    echo ""
    echo "Options:"
    echo "  --branch BRANCH    Specify git branch to deploy (default: main)"
    echo "  --help, -h         Show this help message"
    echo ""
    echo "Environment Variables:"
    echo "  DIGITALOCEAN_TOKEN    Required: Your DigitalOcean API token"
    echo "  DROPLET_SIZE          Optional: Droplet size (default: c-4)"
    echo "  DROPLET_REGION        Optional: Droplet region (default: nyc1)"
    echo ""
    echo "Examples:"
    echo "  $0 --branch droplet-deployment"
    echo "  DROPLET_REGION=fra1 $0 --branch feature/new-setup"
}

while [[ $# -gt 0 ]]; do
    case $1 in
        --branch)
            DEPLOYMENT_BRANCH="$2"
            shift 2
            ;;
        --help|-h)
            show_help
            exit 0
            ;;
        *)
            echo "❌ Error: Unknown option $1"
            echo "Use --help to see available options"
            exit 1
            ;;
    esac
done

# Configuration
DROPLET_NAME="trigger-marketplace-$(date +%s)"
DROPLET_SIZE="${DROPLET_SIZE:-c-4}"
DROPLET_REGION="${DROPLET_REGION:-nyc1}"
DROPLET_IMAGE="docker-20-04"

# Validate required environment variables
if [ -z "${DIGITALOCEAN_TOKEN:-}" ]; then
    echo "❌ Error: DIGITALOCEAN_TOKEN is required"
    echo "   Export your DigitalOcean API token:"
    echo "   export DIGITALOCEAN_TOKEN=your_token_here"
    exit 1
fi

echo "📋 Deployment configuration:"
echo "   Name: $DROPLET_NAME"
echo "   Size: $DROPLET_SIZE (4 vCPU, 8GB RAM, 160GB SSD)"
echo "   Region: $DROPLET_REGION"
echo "   Image: $DROPLET_IMAGE (Docker pre-installed)"
echo "   Branch: $DEPLOYMENT_BRANCH"
echo "   Estimated Cost: ~\$48/month"

# Read cloud-init script
echo "📝 Loading cloud-init configuration..."
if [ ! -f "droplet/cloud-init.yaml" ]; then
    echo "❌ Error: droplet/cloud-init.yaml not found"
    echo "   Run this script from the repository root directory"
    exit 1
fi

# Load and modify cloud-init script to use specified branch
CLOUD_INIT_SCRIPT=$(cat droplet/cloud-init.yaml)

# Update git clone command to use the specified branch
if [ "$DEPLOYMENT_BRANCH" != "main" ]; then
    echo "📝 Modifying cloud-init to deploy branch: $DEPLOYMENT_BRANCH"
    CLOUD_INIT_SCRIPT=$(echo "$CLOUD_INIT_SCRIPT" | sed "s|git clone https://github.com/nick0lay/trigger.dev-digitalocean.git|git clone -b $DEPLOYMENT_BRANCH https://github.com/nick0lay/trigger.dev-digitalocean.git|")
else
    echo "📝 Using default main branch"
fi

echo "📝 Cloud-init script loaded and configured (${#CLOUD_INIT_SCRIPT} characters)"

# Create JSON payload using jq for proper escaping
echo "🔧 Creating API payload..."
API_PAYLOAD=$(jq -n \
  --arg name "$DROPLET_NAME" \
  --arg region "$DROPLET_REGION" \
  --arg size "$DROPLET_SIZE" \
  --arg image "$DROPLET_IMAGE" \
  --arg user_data "$CLOUD_INIT_SCRIPT" \
  '{
    name: $name,
    region: $region,
    size: $size,
    image: $image,
    user_data: $user_data,
    monitoring: true,
    tags: ["trigger-marketplace", "automated-deployment"]
  }')

echo "🔧 JSON payload created (${#API_PAYLOAD} characters)"

# Create droplet via DigitalOcean API
echo "🚀 Creating DigitalOcean droplet..."
API_RESPONSE=$(curl -s -X POST "https://api.digitalocean.com/v2/droplets" \
  -H "Authorization: Bearer ${DIGITALOCEAN_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$API_PAYLOAD")

# Parse response
DROPLET_ID=$(echo "$API_RESPONSE" | jq -r '.droplet.id' 2>/dev/null || echo "")
ERROR_MESSAGE=$(echo "$API_RESPONSE" | jq -r '.message' 2>/dev/null || echo "")

if [ -z "$DROPLET_ID" ] || [ "$DROPLET_ID" = "null" ]; then
    echo "❌ Failed to create droplet"
    echo "   Error: ${ERROR_MESSAGE:-Unknown error}"
    echo "   Response: $API_RESPONSE"
    exit 1
fi

echo "✅ Droplet created successfully!"
echo "   ID: $DROPLET_ID"
echo "   Name: $DROPLET_NAME"

# Store deployment info
echo "$DROPLET_ID" > /tmp/trigger-droplet-id.txt
echo "$DROPLET_NAME" > /tmp/trigger-droplet-name.txt

# Get droplet IP address
echo "⏳ Waiting for IP address assignment..."
MAX_ATTEMPTS=30
ATTEMPT=1
DROPLET_IP=""

while [ $ATTEMPT -le $MAX_ATTEMPTS ]; do
    sleep 5
    IP_RESPONSE=$(curl -s -X GET "https://api.digitalocean.com/v2/droplets/${DROPLET_ID}" \
      -H "Authorization: Bearer ${DIGITALOCEAN_TOKEN}")
    
    DROPLET_IP=$(echo "$IP_RESPONSE" | jq -r '.droplet.networks.v4[0].ip_address' 2>/dev/null || echo "")
    
    if [ -n "$DROPLET_IP" ] && [ "$DROPLET_IP" != "null" ]; then
        echo "✅ IP address assigned: $DROPLET_IP"
        echo "$DROPLET_IP" > /tmp/trigger-droplet-ip.txt
        break
    fi
    
    echo "   Attempt $ATTEMPT/$MAX_ATTEMPTS: Waiting for IP..."
    ATTEMPT=$((ATTEMPT + 1))
done

if [ -z "$DROPLET_IP" ] || [ "$DROPLET_IP" = "null" ]; then
    echo "❌ Failed to get IP address after $MAX_ATTEMPTS attempts"
    exit 1
fi

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "🎉 Trigger.dev Marketplace deployment initiated!"
echo ""
echo "📊 Deployment Details:"
echo "   Droplet ID: $DROPLET_ID"
echo "   Droplet Name: $DROPLET_NAME"
echo "   IP Address: $DROPLET_IP"
echo "   Size: $DROPLET_SIZE"
echo "   Region: $DROPLET_REGION"
echo ""
echo "⏱️ Expected timeline:"
echo "   0-2 min:  Droplet creation and boot"
echo "   2-5 min:  Cloud-init runs, Docker setup"
echo "   5-8 min:  Services start, databases initialize"
echo "   8-12 min: Bootstrap process, worker connection"
echo "   12+ min:  System fully operational"
echo ""
echo "🌍 Access URLs (available after ~10-12 minutes):"
echo "   📱 Webapp Dashboard: http://$DROPLET_IP:3000"
echo "   ⚙️  Supervisor API:   http://$DROPLET_IP:8020/health"
echo "   📦 Registry:         http://$DROPLET_IP:5000"
echo "   💾 MinIO Console:    http://$DROPLET_IP:9001"
echo ""
echo "🔍 Monitor deployment progress:"
echo "   SSH Access: ssh root@$DROPLET_IP"
echo "   Cloud-init: ssh root@$DROPLET_IP 'tail -f /var/log/cloud-init-output.log'"
echo "   Containers: ssh root@$DROPLET_IP 'docker ps'"
echo "   App Logs:   ssh root@$DROPLET_IP 'cd /opt/trigger && docker compose logs -f'"
echo ""
echo "🧪 Test deployment (wait 10-12 minutes):"
echo "   curl -f http://$DROPLET_IP:3000/healthcheck"
echo "   curl -f http://$DROPLET_IP:8020/health"
echo ""
echo "🗑️  Cleanup deployment:"
echo "   doctl compute droplet delete $DROPLET_ID"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"