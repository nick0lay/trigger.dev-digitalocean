#!/bin/bash
set -euo pipefail

# Trigger.dev Git-Based Deployment Script
# Uses existing docker-compose files unchanged for maintainability

LOG_FILE="/var/log/trigger-setup.log"

echo "🌊 Starting Trigger.dev Git-Based Deployment $(date)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Configuration - detect if using host Docker or container Docker
if [ -S /var/run/docker.sock ] && [ -d "/repository" ]; then
    # Using host Docker with repository mounted at /repository
    echo "   🔧 Detected host Docker mode - adjusting paths..."
    REPO_DIR="/repository"
    WEBAPP_DIR="$REPO_DIR/droplet/webapp"
    WORKER_DIR="$REPO_DIR/droplet/worker"
    
    # If HOST_PROJECT_PATH is set, we need to translate paths for volume mounts
    if [ -n "${HOST_PROJECT_PATH:-}" ]; then
        echo "   📁 Host project path: $HOST_PROJECT_PATH"
        # Create symlink to translate paths (Docker daemon will see host paths)
        # This allows docker-compose to find configs at expected locations
        export DOCKER_HOST_REPO_DIR="$HOST_PROJECT_PATH"
    fi
else
    # Normal container mode or DinD
    REPO_DIR="/opt/trigger-deployment"
    WEBAPP_DIR="$REPO_DIR/droplet/webapp"
    WORKER_DIR="$REPO_DIR/droplet/worker"
    export DOCKER_HOST_REPO_DIR="$REPO_DIR"
fi

# Ensure we're in the right directory
cd "$REPO_DIR"

echo "📋 Repository structure:"
ls -la "$REPO_DIR"
echo ""

# Generate secure secrets
echo "🔐 Generating secure secrets..."
SESSION_SECRET=$(openssl rand -hex 32)
MAGIC_LINK_SECRET=$(openssl rand -hex 32) 
ENCRYPTION_KEY=$(openssl rand -hex 32)
MANAGED_WORKER_SECRET=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 16)
CLICKHOUSE_PASSWORD=$(openssl rand -hex 16)
REGISTRY_PASSWORD=$(openssl rand -hex 16)
MINIO_ROOT_PASSWORD=$(openssl rand -hex 16)
OBJECT_STORE_ACCESS_KEY_ID=$(openssl rand -hex 8)
OBJECT_STORE_SECRET_ACCESS_KEY=$(openssl rand -hex 16)

echo "   ✅ Generated all secrets successfully"

# Detect environment and get appropriate IP address
echo "🌐 Getting droplet IP address..."
if [ "${ENV:-}" = "local" ] || [ "$(systemd-detect-virt 2>/dev/null || echo 'none')" != "none" ]; then
    # Local testing mode (Docker container, multipass VM, or explicit local env)
    echo "   🧪 Local/VM testing mode detected"
    DROPLET_IP="127.0.0.1"
    echo "   ✅ Using local IP: $DROPLET_IP"
else
    # DigitalOcean droplet mode
    echo "   🌊 DigitalOcean droplet mode detected"
    DROPLET_IP=""
    i=1
    while [ $i -le 10 ]; do
        DROPLET_IP=$(curl -s http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address || echo "")
        if [ -n "$DROPLET_IP" ]; then
            echo "   ✅ Droplet IP: $DROPLET_IP"
            break
        fi
        echo "   Attempt $i: Waiting for IP address..."
        sleep 5
        i=$((i + 1))
    done
    
    if [ -z "$DROPLET_IP" ]; then
        echo "❌ Failed to get droplet IP address"
        exit 1
    fi
fi

# Docker Registry configurations  
# Use port 5001 for local testing to avoid conflicts with macOS services
if [ -n "${HOST_PROJECT_PATH:-}" ]; then
    DOCKER_REGISTRY_URL=$DROPLET_IP:5001
    REGISTRY_PORT=5001
    # Use host paths for volume mounts in local testing
    CLICKHOUSE_CONFIG_PATH=$HOST_PROJECT_PATH/droplet/configs/clickhouse/override.xml
    REGISTRY_AUTH_PATH=$HOST_PROJECT_PATH/droplet/configs/registry/auth.htpasswd
    echo "   🔧 Using port 5001 for registry in local testing mode"
    echo "   📁 Using host paths for Docker volume mounts"
else
    DOCKER_REGISTRY_URL=$DROPLET_IP:5000
    REGISTRY_PORT=5000
    CLICKHOUSE_CONFIG_PATH=../configs/clickhouse/override.xml
    REGISTRY_AUTH_PATH=../configs/registry/auth.htpasswd
fi

# Create shared environment variables
echo "📝 Creating environment configuration..."
cat > "$WEBAPP_DIR/.env" << EOF
# Generated secrets
SESSION_SECRET=$SESSION_SECRET
MAGIC_LINK_SECRET=$MAGIC_LINK_SECRET
ENCRYPTION_KEY=$ENCRYPTION_KEY
MANAGED_WORKER_SECRET=$MANAGED_WORKER_SECRET
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
CLICKHOUSE_PASSWORD=$CLICKHOUSE_PASSWORD
REGISTRY_PASSWORD=$REGISTRY_PASSWORD
MINIO_ROOT_PASSWORD=$MINIO_ROOT_PASSWORD
OBJECT_STORE_ACCESS_KEY_ID=$OBJECT_STORE_ACCESS_KEY_ID
OBJECT_STORE_SECRET_ACCESS_KEY=$OBJECT_STORE_SECRET_ACCESS_KEY

# Database configurations
DATABASE_URL=postgresql://postgres:$POSTGRES_PASSWORD@postgres:5432/main?schema=public&sslmode=disable
DIRECT_URL=postgresql://postgres:$POSTGRES_PASSWORD@postgres:5432/main?schema=public&sslmode=disable
POSTGRES_USER=postgres
POSTGRES_DB=main

# ClickHouse configurations
CLICKHOUSE_USER=default
CLICKHOUSE_URL=http://default:$CLICKHOUSE_PASSWORD@clickhouse:8123?secure=false
RUN_REPLICATION_CLICKHOUSE_URL=http://default:$CLICKHOUSE_PASSWORD@clickhouse:8123

# MinIO/Object Store configurations
MINIO_ROOT_USER=admin
OBJECT_STORE_BASE_URL=http://minio:9000

# Docker Registry configurations
DOCKER_REGISTRY_URL=$DOCKER_REGISTRY_URL
DOCKER_REGISTRY_USERNAME=registry-user
DOCKER_REGISTRY_PASSWORD=$REGISTRY_PASSWORD
DOCKER_REGISTRY_NAMESPACE=trigger

# Application URLs (external access)
APP_ORIGIN=http://$DROPLET_IP:3000
LOGIN_ORIGIN=http://$DROPLET_IP:3000
API_ORIGIN=http://$DROPLET_IP:3000
DEV_OTEL_EXPORTER_OTLP_ENDPOINT=http://$DROPLET_IP:3000/otel

# Image versions (pinned for stability)
TRIGGER_IMAGE_TAG=v4.0.0
TRIGGER_CLI_TAG=v4.0.0

# Networking configuration
WEBAPP_PUBLISH_IP=0.0.0.0
POSTGRES_PUBLISH_IP=127.0.0.1
REDIS_PUBLISH_IP=127.0.0.1
CLICKHOUSE_PUBLISH_IP=127.0.0.1
REGISTRY_PUBLISH_IP=127.0.0.1
REGISTRY_PORT=${REGISTRY_PORT:-5000}
CLICKHOUSE_CONFIG_PATH=${CLICKHOUSE_CONFIG_PATH:-../configs/clickhouse/override.xml}
REGISTRY_AUTH_PATH=${REGISTRY_AUTH_PATH:-../configs/registry/auth.htpasswd}
MINIO_PUBLISH_IP=127.0.0.1

# Performance settings
NODE_MAX_OLD_SPACE_SIZE=2048
RESTART_POLICY=unless-stopped
EOF

# Copy environment to worker directory
cp "$WEBAPP_DIR/.env" "$WORKER_DIR/.env"

# Add worker-specific environment variables to worker .env
cat >> "$WORKER_DIR/.env" << EOF

# Worker/Supervisor specific configurations
TRIGGER_API_URL=http://webapp:3000
OTEL_EXPORTER_OTLP_ENDPOINT=http://webapp:3000/otel
EOF

echo "   ✅ Environment files created"

# Create registry auth file
echo "🔐 Creating registry authentication..."
mkdir -p "$REPO_DIR/droplet/configs/registry"
echo "registry-user:$(openssl passwd -apr1 $REGISTRY_PASSWORD)" > "$REPO_DIR/droplet/configs/registry/auth.htpasswd"
echo "   ✅ Registry auth created"

# Configure firewall
echo "🔥 Configuring firewall..."
ufw allow 22/tcp   # SSH
ufw allow 3000/tcp # Webapp
ufw allow 8020/tcp # Supervisor API  
ufw allow 5000/tcp # Registry
ufw --force enable
echo "   ✅ Firewall configured"

# Create external networks
echo "🌐 Creating Docker networks..."
docker network create webapp --driver bridge 2>/dev/null || echo "   webapp network exists"
docker network create supervisor --driver bridge 2>/dev/null || echo "   supervisor network exists"  
docker network create docker-proxy --driver bridge 2>/dev/null || echo "   docker-proxy network exists"
echo "   ✅ Networks ready"

# Start webapp services (includes databases)
echo "🚀 Starting webapp services (databases + webapp)..."
cd "$WEBAPP_DIR"

# Check if this is a fresh deployment or reusing existing data
if docker volume inspect trigger_postgres >/dev/null 2>&1; then
    echo "⚠️  Detected existing PostgreSQL data volume"
    echo "   Options:"
    echo "   1. Remove volumes for fresh start: docker compose down -v"
    echo "   2. Reuse existing data (keeping old passwords)"
    
    # For local testing, always start fresh
    if [ -n "${HOST_PROJECT_PATH:-}" ]; then
        echo "   🧹 Local testing mode - removing old volumes for clean start..."
        docker compose down -v 2>/dev/null || true
    else
        docker compose down 2>/dev/null || true
    fi
else
    docker compose down 2>/dev/null || true
fi

echo "   Starting services..."

# Start services with proper configuration
if docker compose up -d; then
    echo "   ✅ Webapp services started"
else
    echo "❌ Failed to start webapp services"
    docker compose logs
    exit 1
fi

# Wait for databases to be ready
echo "⏳ Waiting for database services to be healthy..."
for i in {1..60}; do
    if docker compose ps --filter "health=healthy" | grep -E "(postgres|redis|clickhouse)" > /dev/null; then
        healthy_count=$(docker compose ps --filter "health=healthy" | grep -E "(postgres|redis|clickhouse)" | wc -l)
        if [ "$healthy_count" -ge 3 ]; then
            echo "   ✅ Database services are healthy"
            break
        fi
    fi
    echo "   Attempt $i/60: Waiting for databases..."
    sleep 5
done

# Check webapp health
echo "⏳ Waiting for webapp to be ready..."
for i in {1..60}; do
    if curl -f http://localhost:3000/healthcheck >/dev/null 2>&1; then
        echo "   ✅ Webapp is healthy"
        break
    fi
    echo "   Attempt $i/60: Waiting for webapp..."
    sleep 5
done

# Start worker services 
echo "🚀 Starting worker services (supervisor + docker-proxy)..."
cd "$WORKER_DIR"
docker compose down 2>/dev/null || true

if docker compose up -d; then
    echo "   ✅ Worker services started"
else
    echo "❌ Failed to start worker services"
    docker compose logs
    exit 1
fi

# Wait for supervisor to be ready
echo "⏳ Waiting for supervisor to be ready..."
for i in {1..60}; do
    if curl -f http://localhost:8020/health >/dev/null 2>&1; then
        echo "   ✅ Supervisor is healthy"
        break
    fi
    echo "   Attempt $i/60: Waiting for supervisor..."
    sleep 5
done

# Final validation
echo "🧪 Running final deployment validation..."
cd "$REPO_DIR"

# Check all containers are running
webapp_containers=$(cd "$WEBAPP_DIR" && docker compose ps --format "table {{.Service}}\t{{.Status}}" | grep -c "Up" || echo "0")
worker_containers=$(cd "$WORKER_DIR" && docker compose ps --format "table {{.Service}}\t{{.Status}}" | grep -c "Up" || echo "0")

echo "📊 Deployment Status:"
echo "   Webapp containers running: $webapp_containers/8"
echo "   Worker containers running: $worker_containers/2"

# Display all running containers
echo ""
echo "🐳 All running containers:"
cd "$WEBAPP_DIR" && echo "Webapp services:" && docker compose ps
echo ""
cd "$WORKER_DIR" && echo "Worker services:" && docker compose ps

# Final health checks
echo ""
echo "🏥 Final Health Checks:"
if curl -f http://localhost:3000/healthcheck >/dev/null 2>&1; then
    echo "   ✅ Webapp: http://$DROPLET_IP:3000"
else
    echo "   ❌ Webapp health check failed"
fi

if curl -f http://localhost:8020/health >/dev/null 2>&1; then
    echo "   ✅ Supervisor: http://$DROPLET_IP:8020"
else
    echo "   ❌ Supervisor health check failed"
fi

# Log completion
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "🎉 Trigger.dev Git-Based Deployment Complete!"
echo ""
echo "📊 Access Information:"
echo "   Dashboard: http://$DROPLET_IP:3000"
echo "   Supervisor API: http://$DROPLET_IP:8020"
echo "   Docker Registry: http://$DROPLET_IP:5000"
echo ""
echo "🔍 Monitoring:"
echo "   Setup Log: $LOG_FILE"
echo "   Webapp Services: cd $WEBAPP_DIR && docker compose logs -f"
echo "   Worker Services: cd $WORKER_DIR && docker compose logs -f"
echo ""
echo "📋 Management Commands:"
echo "   Restart webapp: cd $WEBAPP_DIR && docker compose restart"
echo "   Restart worker: cd $WORKER_DIR && docker compose restart"
echo "   View all containers: docker ps"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

echo "$(date): Git-based deployment completed successfully" >> "$LOG_FILE"