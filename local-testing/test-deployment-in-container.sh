#!/bin/bash
set -euo pipefail

# Test Deployment in Container - Orchestrates droplet simulation testing
# This script runs on the HOST and manages the droplet simulator container

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
LOG_FILE="$SCRIPT_DIR/logs/droplet-test.log"
CONTAINER_NAME="trigger-droplet-simulator"

# Create directories
mkdir -p "$SCRIPT_DIR/logs" "$SCRIPT_DIR/test-results"

# Set up logging
exec 1> >(tee -a "$LOG_FILE")
exec 2> >(tee -a "$LOG_FILE" >&2)

echo "🎭 Trigger.dev Droplet Simulation Test - $(date)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# Parse command line options
USE_HOST_DOCKER=false
KEEP_RUNNING=false
SKIP_BUILD=false
TIMEOUT_MINUTES=15

while [[ $# -gt 0 ]]; do
    case $1 in
        --host-docker)
            USE_HOST_DOCKER=true
            shift
            ;;
        --keep-running)
            KEEP_RUNNING=true
            shift
            ;;
        --skip-build)
            SKIP_BUILD=true
            shift
            ;;
        --timeout)
            TIMEOUT_MINUTES="$2"
            shift 2
            ;;
        --help|-h)
            echo "Usage: $0 [options]"
            echo ""
            echo "Options:"
            echo "  --host-docker     Use host Docker socket instead of Docker-in-Docker"
            echo "  --keep-running    Keep container running after test for debugging"
            echo "  --skip-build      Skip building the droplet image"
            echo "  --timeout MIN     Set timeout in minutes (default: 15)"
            echo "  --help            Show this help message"
            echo ""
            echo "Examples:"
            echo "  $0                           # Run with Docker-in-Docker"
            echo "  $0 --host-docker             # Use host Docker socket"
            echo "  $0 --keep-running            # Keep container for debugging"
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            exit 1
            ;;
    esac
done

echo "📋 Test Configuration:"
echo "   Project Root: $PROJECT_ROOT"
echo "   Host Docker: $USE_HOST_DOCKER"
echo "   Keep Running: $KEEP_RUNNING"
echo "   Skip Build: $SKIP_BUILD"
echo "   Timeout: ${TIMEOUT_MINUTES} minutes"
echo ""

# Step 1: Clean up any existing container
echo "🧹 Step 1: Cleaning up existing containers..."
if docker ps -a | grep -q "$CONTAINER_NAME"; then
    echo "   Stopping and removing existing container..."
    docker stop "$CONTAINER_NAME" 2>/dev/null || true
    docker rm "$CONTAINER_NAME" 2>/dev/null || true
    echo "   ✅ Cleaned up existing container"
else
    echo "   ✅ No existing container to clean up"
fi

# Step 2: Build the droplet simulator image
if [ "$SKIP_BUILD" = false ]; then
    echo "🔨 Step 2: Building droplet simulator image..."
    cd "$SCRIPT_DIR"
    if docker compose -f docker-compose.droplet-test.yml build droplet-simulator; then
        echo "   ✅ Droplet simulator image built successfully"
    else
        echo "   ❌ Failed to build droplet simulator image"
        exit 1
    fi
else
    echo "⏭️  Step 2: Skipping image build (--skip-build)"
fi

# Step 3: Configure Docker access method
echo "🔧 Step 3: Configuring Docker access..."

# Auto-detect best Docker access method if not specified
if [ "$USE_HOST_DOCKER" = false ]; then
    echo "   Checking Docker-in-Docker compatibility..."
    
    # Check if system supports DinD
    DINP_COMPATIBLE=true
    
    # Check if running in a container (which makes DinD more difficult)
    if [ -f /.dockerenv ]; then
        echo "   ⚠️  Running inside a container - DinD may not work reliably"
        DINP_COMPATIBLE=false
    fi
    
    # Check for required kernel features
    if [ ! -d /sys/fs/cgroup ]; then
        echo "   ⚠️  No cgroup filesystem - DinD may not work"
        DINP_COMPATIBLE=false
    fi
    
    # Check if host Docker socket is available as alternative
    HOST_DOCKER_AVAILABLE=false
    if [ -S /var/run/docker.sock ]; then
        if docker info >/dev/null 2>&1; then
            HOST_DOCKER_AVAILABLE=true
            echo "   ✅ Host Docker socket available as fallback"
        fi
    fi
    
    # Auto-switch to host Docker if DinD seems problematic
    if [ "$DINP_COMPATIBLE" = false ] && [ "$HOST_DOCKER_AVAILABLE" = true ]; then
        echo "   🔄 Auto-switching to host Docker socket for better reliability"
        USE_HOST_DOCKER=true
    fi
fi

# Configure Docker access based on final decision
if [ "$USE_HOST_DOCKER" = true ]; then
    echo "   Using host Docker socket"
    
    # Verify host Docker socket is accessible
    if [ ! -S /var/run/docker.sock ]; then
        echo "   ❌ Docker socket not found at /var/run/docker.sock"
        exit 1
    fi
    
    if ! docker info >/dev/null 2>&1; then
        echo "   ❌ Host Docker not accessible"
        echo "   Docker socket permissions:"
        ls -la /var/run/docker.sock
        exit 1
    fi
    
    echo "   ✅ Host Docker verified: $(docker version --format '{{.Server.Version}}')"
    DOCKER_MODE="host"
else
    echo "   Using Docker-in-Docker (isolated)"
    echo "   ⚠️  DinD requires privileged mode and may be slower"
    DOCKER_MODE="dind"
fi

# Step 4: Start the droplet simulator container
echo "🚀 Step 4: Starting droplet simulator container..."
cd "$SCRIPT_DIR"

# Start using docker-compose
if [ "$USE_HOST_DOCKER" = true ]; then
    # Modify compose file temporarily to add socket mount and host path
    # Pass the actual host path for volume translation
    docker compose -f docker-compose.droplet-test.yml run \
        -d \
        --name "$CONTAINER_NAME" \
        -v /var/run/docker.sock:/var/run/docker.sock \
        -e HOST_PROJECT_PATH="$PROJECT_ROOT" \
        droplet-simulator
else
    docker compose -f docker-compose.droplet-test.yml up -d droplet-simulator
fi

# Wait for container to be ready with enhanced diagnostics
echo "   Waiting for container to be ready..."
CONTAINER_READY=false

for i in {1..60}; do
    # First check if container is still running
    if ! docker ps | grep -q "$CONTAINER_NAME"; then
        echo "   ❌ Container stopped running"
        echo "   Container logs:"
        docker logs "$CONTAINER_NAME" --tail 20
        exit 1
    fi
    
    # Check if Docker is accessible inside container
    if docker exec "$CONTAINER_NAME" docker info >/dev/null 2>&1; then
        echo "   ✅ Container ready after $i attempts ($(($i * 2)) seconds)"
        
        # Show Docker version inside container
        docker exec "$CONTAINER_NAME" docker version --format 'json' 2>/dev/null | jq -r '"   Docker inside container: " + .Server.Version' 2>/dev/null || echo "   Docker version: available"
        
        CONTAINER_READY=true
        break
    fi
    
    # Provide periodic status updates with more detail
    if [ $((i % 15)) -eq 0 ]; then
        echo "   ⏳ Still waiting after $i attempts ($(($i * 2)) seconds)..."
        echo "   Container status: $(docker inspect "$CONTAINER_NAME" --format '{{.State.Status}}')"
        
        # Show recent container logs for debugging
        echo "   Recent container output:"
        docker logs "$CONTAINER_NAME" --tail 5 --since 30s | sed 's/^/   /'
    else
        echo "   Attempt $i/60: Waiting for Docker in container..."
    fi
    
    sleep 2
done

if [ "$CONTAINER_READY" != "true" ]; then
    echo "   ❌ Container not ready after 60 attempts (120 seconds)"
    echo ""
    echo "🔍 Debugging Information:"
    echo "   Container status: $(docker inspect "$CONTAINER_NAME" --format '{{.State.Status}}')"
    echo "   Container health: $(docker inspect "$CONTAINER_NAME" --format '{{.State.Health.Status}}' 2>/dev/null || echo "no healthcheck")"
    echo ""
    echo "   Full container logs:"
    docker logs "$CONTAINER_NAME"
    echo ""
    echo "💡 Try running with --host-docker flag for better compatibility:"
    echo "   $0 --host-docker"
    exit 1
fi

# Step 5: Monitor deployment progress
echo "📊 Step 5: Monitoring deployment progress..."
echo "   Container is running. Deployment starting..."
echo ""

# Function to check deployment status
check_deployment_status() {
    # Check if deployment script has completed
    if docker exec "$CONTAINER_NAME" test -f /var/log/deployment-report.json 2>/dev/null; then
        return 0
    fi
    return 1
}

# Monitor deployment with timeout
start_time=$(date +%s)
timeout_seconds=$((TIMEOUT_MINUTES * 60))
last_container_count=0

echo "   Monitoring deployment (timeout: ${TIMEOUT_MINUTES}m)..."
echo "   ─────────────────────────────────────────────"

while true; do
    current_time=$(date +%s)
    elapsed=$((current_time - start_time))
    
    # Check timeout
    if [ $elapsed -gt $timeout_seconds ]; then
        echo ""
        echo "   ❌ Timeout reached (${TIMEOUT_MINUTES} minutes)"
        break
    fi
    
    # Check if deployment completed
    if check_deployment_status; then
        echo ""
        echo "   ✅ Deployment completed!"
        break
    fi
    
    # Show progress
    container_count=$(docker exec "$CONTAINER_NAME" docker ps -q 2>/dev/null | wc -l || echo "0")
    if [ "$container_count" != "$last_container_count" ]; then
        echo "   $(date +%H:%M:%S) - Containers running: $container_count"
        last_container_count=$container_count
    fi
    
    # Show recent logs
    if [ $((elapsed % 30)) -eq 0 ] && [ $elapsed -gt 0 ]; then
        echo "   $(date +%H:%M:%S) - Still deploying... ($elapsed seconds elapsed)"
    fi
    
    sleep 5
done

echo "   ─────────────────────────────────────────────"

# Step 6: Retrieve deployment results
echo "📈 Step 6: Retrieving deployment results..."

# Copy deployment report if it exists
if docker exec "$CONTAINER_NAME" test -f /var/log/deployment-report.json 2>/dev/null; then
    docker cp "$CONTAINER_NAME:/var/log/deployment-report.json" "$SCRIPT_DIR/test-results/deployment-report.json"
    echo "   ✅ Deployment report retrieved"
    
    # Display report
    echo ""
    echo "   Deployment Report:"
    echo "   ─────────────────────────────────────────────"
    cat "$SCRIPT_DIR/test-results/deployment-report.json" | jq '.' 2>/dev/null || cat "$SCRIPT_DIR/test-results/deployment-report.json"
    echo "   ─────────────────────────────────────────────"
else
    echo "   ⚠️  No deployment report found"
fi

# Copy logs
echo "   Copying container logs..."
docker logs "$CONTAINER_NAME" > "$SCRIPT_DIR/test-results/container.log" 2>&1
docker exec "$CONTAINER_NAME" cat /var/log/cloud-init-simulation.log > "$SCRIPT_DIR/test-results/cloud-init-simulation.log" 2>/dev/null || true

# Step 7: Test deployed services from host
echo "🧪 Step 7: Testing deployed services from host..."

WEBAPP_TEST="failed"
SUPERVISOR_TEST="failed"
REGISTRY_TEST="failed"

# Test webapp
echo -n "   Testing webapp (http://localhost:3000)... "
if curl -f -s http://localhost:3000/healthcheck >/dev/null 2>&1; then
    echo "✅ Success"
    WEBAPP_TEST="success"
else
    echo "❌ Failed"
fi

# Test supervisor
echo -n "   Testing supervisor (http://localhost:8020)... "
if curl -f -s http://localhost:8020/health >/dev/null 2>&1; then
    echo "✅ Success"
    SUPERVISOR_TEST="success"
else
    echo "❌ Failed"
fi

# Test registry
echo -n "   Testing registry (http://localhost:5001)... "
if curl -f -s http://localhost:5001/ >/dev/null 2>&1; then
    echo "✅ Success"
    REGISTRY_TEST="success"
else
    echo "⚠️  Failed (may require auth)"
    REGISTRY_TEST="auth-required"
fi

# Show running containers inside the simulator
echo ""
echo "   Containers running inside simulator:"
docker exec "$CONTAINER_NAME" docker ps --format "table {{.Names}}\t{{.Status}}" 2>/dev/null || echo "   Could not list containers"

# Step 8: Generate final test report
echo "📊 Step 8: Generating final test report..."

FINAL_REPORT="$SCRIPT_DIR/test-results/final-test-report.json"
cat > "$FINAL_REPORT" << EOF
{
  "test_execution": {
    "timestamp": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
    "duration_seconds": $elapsed,
    "timeout_minutes": $TIMEOUT_MINUTES,
    "host_docker": $USE_HOST_DOCKER
  },
  "service_tests": {
    "webapp": "$WEBAPP_TEST",
    "supervisor": "$SUPERVISOR_TEST",
    "registry": "$REGISTRY_TEST"
  },
  "container_info": {
    "name": "$CONTAINER_NAME",
    "containers_deployed": $(docker exec "$CONTAINER_NAME" docker ps -q 2>/dev/null | wc -l || echo "0")
  },
  "artifacts": {
    "deployment_report": "test-results/deployment-report.json",
    "container_log": "test-results/container.log",
    "simulation_log": "test-results/cloud-init-simulation.log"
  }
}
EOF

echo "   ✅ Final report saved to: $FINAL_REPORT"

# Step 9: Cleanup or keep running
if [ "$KEEP_RUNNING" = true ]; then
    echo "🔧 Step 9: Container kept running for debugging"
    echo ""
    echo "   Useful commands:"
    echo "   • Shell access: docker exec -it $CONTAINER_NAME bash"
    echo "   • View logs: docker exec $CONTAINER_NAME cat /var/log/cloud-init-simulation.log"
    echo "   • List containers: docker exec $CONTAINER_NAME docker ps"
    echo "   • Stop container: docker stop $CONTAINER_NAME && docker rm $CONTAINER_NAME"
else
    echo "🧹 Step 9: Cleaning up..."
    docker stop "$CONTAINER_NAME" >/dev/null 2>&1
    docker rm "$CONTAINER_NAME" >/dev/null 2>&1
    echo "   ✅ Container removed"
fi

# Final summary
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "🏁 Droplet Simulation Test Complete!"
echo ""
echo "📊 Test Summary:"
echo "   Duration: ${elapsed} seconds"
echo "   Webapp: $WEBAPP_TEST"
echo "   Supervisor: $SUPERVISOR_TEST"
echo "   Registry: $REGISTRY_TEST"
echo ""
echo "📁 Test Artifacts:"
echo "   Final Report: $FINAL_REPORT"
echo "   Deployment Report: $SCRIPT_DIR/test-results/deployment-report.json"
echo "   Container Log: $SCRIPT_DIR/test-results/container.log"
echo "   Test Log: $LOG_FILE"
echo ""

# Determine overall success
if [ "$WEBAPP_TEST" = "success" ] && [ "$SUPERVISOR_TEST" = "success" ]; then
    echo "✅ TEST PASSED - Deployment successful in simulated droplet!"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    exit 0
else
    echo "❌ TEST FAILED - Deployment did not complete successfully"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    exit 1
fi