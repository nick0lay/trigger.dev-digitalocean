#!/bin/bash
set -euo pipefail

# Simulate Cloud-Init Deployment Process
# This script runs INSIDE the droplet simulator container
# It mimics what cloud-init would do on a real DigitalOcean droplet

LOG_FILE="/var/log/cloud-init-simulation.log"
exec 1> >(tee -a "$LOG_FILE")
exec 2> >(tee -a "$LOG_FILE" >&2)

echo "☁️  Starting Cloud-Init Simulation - $(date)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "📋 Environment Information:"
echo "   Container ID: $(hostname)"
echo "   Simulated Droplet ID: ${DROPLET_ID:-unknown}"
echo "   Simulated IP: ${DROPLET_IP:-10.0.0.2}"
echo "   Docker Version: $(docker --version)"
echo ""

# Step 1: Simulate package installation (packages from cloud-init.yaml)
echo "📦 Step 1: Installing packages (simulating cloud-init packages section)..."
# In the container, Docker is already installed, so we just verify
if command -v docker &> /dev/null && command -v git &> /dev/null; then
    echo "   ✅ Required packages already available"
else
    echo "   ❌ Missing required packages"
    exit 1
fi

# Step 2: Enable and start Docker (from cloud-init runcmd)
echo "🐳 Step 2: Ensuring Docker daemon is running..."
if docker info >/dev/null 2>&1; then
    echo "   ✅ Docker daemon is running"
    docker version
else
    echo "   ❌ Docker daemon not accessible"
    echo "   Attempting to start Docker..."
    dockerd &
    sleep 10
    if docker info >/dev/null 2>&1; then
        echo "   ✅ Docker daemon started successfully"
    else
        echo "   ❌ Failed to start Docker daemon"
        exit 1
    fi
fi

# Step 3: Simulate git clone (from cloud-init runcmd)
echo "📥 Step 3: Simulating repository clone..."
REPO_DIR="/opt/trigger-deployment"

# In simulation, we copy from mounted repository instead of actual git clone
if [ -d "/repository" ]; then
    echo "   Copying repository from /repository to $REPO_DIR..."
    rm -rf "$REPO_DIR"
    cp -r "/repository" "$REPO_DIR"
    echo "   ✅ Repository copied successfully"
else
    echo "   ⚠️  No repository mounted, attempting actual git clone..."
    git clone https://github.com/nick0lay/trigger.dev-digitalocean.git "$REPO_DIR" || {
        echo "   ❌ Failed to clone repository"
        exit 1
    }
fi

# Verify repository structure
echo "   Repository structure:"
ls -la "$REPO_DIR"
echo ""

# Step 4: Make scripts executable (from cloud-init runcmd)
echo "🔐 Step 4: Making scripts executable..."
if [ -d "$REPO_DIR/scripts" ]; then
    chmod +x "$REPO_DIR/scripts"/*.sh 2>/dev/null || echo "   No scripts to make executable"
    echo "   ✅ Scripts permissions set"
else
    echo "   ⚠️  Scripts directory not found"
fi

# Step 5: Run the main setup script (from cloud-init runcmd)
echo "🚀 Step 5: Running main deployment script..."
cd "$REPO_DIR"

# Check if setup script exists
if [ -f "./scripts/setup-trigger.sh" ]; then
    echo "   Found setup-trigger.sh, executing..."
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    
    # Set environment variables for the setup script
    export REPO_DIR="$REPO_DIR"
    export WEBAPP_DIR="$REPO_DIR/droplet/webapp"
    export WORKER_DIR="$REPO_DIR/droplet/worker"
    
    # Execute the actual setup script
    if bash ./scripts/setup-trigger.sh; then
        echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
        echo "   ✅ Setup script completed successfully"
    else
        echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
        echo "   ❌ Setup script failed with exit code $?"
        exit 1
    fi
else
    echo "   ❌ Setup script not found at ./scripts/setup-trigger.sh"
    echo "   Available files:"
    ls -la ./scripts/ 2>/dev/null || echo "   No scripts directory"
    exit 1
fi

# Step 6: Validate deployment (simulating cloud-init final validation)
echo ""
echo "🧪 Step 6: Validating deployment..."

# Wait a bit for services to stabilize
echo "   Waiting 30 seconds for services to stabilize..."
sleep 30

# Check running containers
echo "   Running containers:"
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"

# Test health endpoints
echo ""
echo "   Testing service health endpoints..."

WEBAPP_HEALTH="unhealthy"
SUPERVISOR_HEALTH="unhealthy"
REGISTRY_HEALTH="unhealthy"

# Test webapp
if curl -f http://localhost:3000/healthcheck >/dev/null 2>&1; then
    echo "   ✅ Webapp health check passed"
    WEBAPP_HEALTH="healthy"
else
    echo "   ❌ Webapp health check failed"
fi

# Test supervisor
if curl -f http://localhost:8020/health >/dev/null 2>&1; then
    echo "   ✅ Supervisor health check passed"
    SUPERVISOR_HEALTH="healthy"
else
    echo "   ❌ Supervisor health check failed"
fi

# Test registry
if curl -f http://localhost:5000/ >/dev/null 2>&1; then
    echo "   ✅ Registry health check passed"
    REGISTRY_HEALTH="healthy"
else
    echo "   ⚠️  Registry health check failed (may be normal if auth required)"
    REGISTRY_HEALTH="auth-required"
fi

# Check container logs for errors
echo ""
echo "   Checking for container errors..."
ERROR_COUNT=0
for container in $(docker ps -q); do
    CONTAINER_NAME=$(docker inspect -f '{{.Name}}' "$container" | sed 's/^\///')
    ERRORS=$(docker logs "$container" 2>&1 | grep -i "error\|fatal\|critical" | wc -l)
    if [ "$ERRORS" -gt 0 ]; then
        echo "   ⚠️  Container $CONTAINER_NAME has $ERRORS error messages"
        ERROR_COUNT=$((ERROR_COUNT + ERRORS))
    fi
done

if [ "$ERROR_COUNT" -eq 0 ]; then
    echo "   ✅ No critical errors found in container logs"
else
    echo "   ⚠️  Total error messages found: $ERROR_COUNT"
fi

# Generate deployment report
echo ""
echo "📊 Generating deployment report..."
REPORT_FILE="/var/log/deployment-report.json"

cat > "$REPORT_FILE" << EOF
{
  "simulation": {
    "timestamp": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
    "droplet_id": "${DROPLET_ID:-simulated}",
    "droplet_ip": "${DROPLET_IP:-10.0.0.2}",
    "container_id": "$(hostname)"
  },
  "deployment": {
    "webapp_health": "$WEBAPP_HEALTH",
    "supervisor_health": "$SUPERVISOR_HEALTH",
    "registry_health": "$REGISTRY_HEALTH",
    "container_count": $(docker ps -q | wc -l),
    "error_count": $ERROR_COUNT
  },
  "services": {
    "docker_version": "$(docker --version | cut -d' ' -f3 | tr -d ',')",
    "compose_version": "$(docker compose version --short)"
  }
}
EOF

echo "   ✅ Report saved to $REPORT_FILE"

# Final summary
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "🏁 Cloud-Init Simulation Complete!"
echo ""
echo "📊 Deployment Summary:"
echo "   Webapp: $WEBAPP_HEALTH"
echo "   Supervisor: $SUPERVISOR_HEALTH"
echo "   Registry: $REGISTRY_HEALTH"
echo "   Running Containers: $(docker ps -q | wc -l)"
echo "   Error Count: $ERROR_COUNT"
echo ""

# Determine overall success
if [ "$WEBAPP_HEALTH" = "healthy" ] && [ "$SUPERVISOR_HEALTH" = "healthy" ]; then
    echo "✅ DEPLOYMENT SIMULATION SUCCESSFUL!"
    echo ""
    echo "📝 Access Information:"
    echo "   Dashboard: http://localhost:3000"
    echo "   Supervisor: http://localhost:8020"
    echo "   Registry: http://localhost:5000"
    echo ""
    echo "🔍 Debug Commands (run from host):"
    echo "   Logs: docker exec trigger-droplet-simulator docker logs <container>"
    echo "   Shell: docker exec -it trigger-droplet-simulator bash"
    echo "   Status: docker exec trigger-droplet-simulator docker ps"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    
    # Keep container running for inspection
    echo ""
    echo "📌 Container will stay running for inspection. Press Ctrl+C to exit."
    
    # Keep the container alive
    tail -f /dev/null
else
    echo "❌ DEPLOYMENT SIMULATION FAILED!"
    echo ""
    echo "🔍 Debug Information:"
    echo "   Check logs: /var/log/cloud-init-simulation.log"
    echo "   Check containers: docker ps -a"
    echo "   Check Docker logs: docker logs <container-name>"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    exit 1
fi