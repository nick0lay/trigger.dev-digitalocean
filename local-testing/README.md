# Local Testing Environment

Simulates DigitalOcean droplet deployment locally using Docker containers. Tests the **actual deployment process** without cloud costs.

## Quick Start

```bash
# Your main test command (recommended - 2-3 minutes)
./test-deployment-in-container.sh --host-docker

# Keep container running for debugging
./test-deployment-in-container.sh --host-docker --keep-running

# Other useful options
./test-deployment-in-container.sh --host-docker --timeout 10
./test-deployment-in-container.sh --help  # See all options
```

**After successful deployment:**
- **Webapp**: http://localhost:3000 (main Trigger.dev dashboard)
- **Supervisor**: http://localhost:8020 (worker management API)  
- **Registry**: http://localhost:5001 (Docker image registry - 5001 to avoid macOS conflicts)
- **Generated `.env` files**: `droplet/webapp/.env` and `droplet/worker/.env`

## How It Works

```
Host Machine
└── Docker Container (Simulates DigitalOcean Droplet)
    ├── Ubuntu 22.04 + Docker
    ├── Runs scripts/setup-trigger.sh (same as production)
    └── Docker-in-Docker
        └── All Trigger.dev services
```

**Key principle**: Tests the deployment **process**, not just whether services run.

## Testing Scripts

- **`test-deployment-in-container.sh`** - Main testing script (Docker-in-Docker simulation)
- **`simulate-cloud-init.sh`** - Internal helper script (runs inside container automatically)
- **`docker-compose.droplet-test.yml`** - Container orchestration for testing  
- **`Dockerfile.droplet`** - Droplet simulator image definition

## Individual Validation Tools

For targeted testing of specific components, you can use these individual validation commands:

```bash
# Validate Docker Compose configurations
docker compose -f ../droplet/webapp/docker-compose.yml config -q
docker compose -f ../droplet/worker/docker-compose.yml config -q 

# Validate cloud-init syntax (requires yamllint)
yamllint ../droplet/cloud-init.yaml

# Validate shell scripts (requires shellcheck)
shellcheck ../scripts/*.sh local-testing/*.sh

# Test individual service health endpoints (after deployment)
curl -f http://localhost:3000/healthcheck  # Webapp
curl -f http://localhost:8020/health       # Supervisor  
curl -f http://localhost:5001/v2/          # Registry
```

**Optional Tools Installation:**
```bash
# Install validation tools (macOS)
brew install yamllint shellcheck

# Install validation tools (Ubuntu/Debian)  
sudo apt-get install yamllint shellcheck
```

## Debugging

```bash
# Keep container running for inspection
./test-deployment-in-container.sh --host-docker --keep-running

# Access the container
docker exec -it trigger-droplet-simulator bash

# Check logs
docker logs trigger-droplet-simulator
cat /var/log/cloud-init-simulation.log
```

## Benefits vs DigitalOcean Testing

- **Speed**: 2-5 minutes vs 10+ minutes
- **Cost**: Free vs $0.05-0.20 per test  
- **Debugging**: Full local access vs SSH
- **Iteration**: Test uncommitted changes

Uses actual production docker-compose files and deployment scripts unchanged.

## Future Improvements

### Real VM Testing with Multipass
While Docker-in-Docker simulation is sufficient for development, we could add authentic VM testing:

- **Multipass VM testing** - Test in real Ubuntu VMs (more authentic but slower)
- **Local code mounting** - Test without requiring commits 
- **Full cloud-init validation** - Test actual cloud-init configuration

**Current trade-off**: Docker simulation is 5-10x faster (2-3 min vs 15-20 min) and sufficient for validating deployment logic. Real VM testing would be valuable for final validation but too slow for regular development workflow.