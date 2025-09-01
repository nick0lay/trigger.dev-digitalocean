# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This repository contains deployment scripts and configuration for deploying Trigger.dev as a 1-click application on the DigitalOcean Marketplace. The project enables users to deploy a complete Trigger.dev instance with webapp, supervisor, and all required services on a single DigitalOcean droplet.

## Architecture

The deployment follows a single-droplet all-in-one approach using Docker Compose to orchestrate 8+ services:

- **Webapp** (port 3000): Main API and dashboard
- **Supervisor** (port 8020): Task execution management  
- **PostgreSQL** (port 5432): Primary database
- **Redis** (port 6379): Cache and queues
- **ClickHouse** (ports 8123/9000): Analytics database
- **Electric** (port 3000): Real-time sync
- **Registry** (port 5000): Docker image registry
- **MinIO** (ports 9000/9001): Object storage
- **Docker-Proxy** (port 2375): Secure Docker socket access

## Project Structure

```
/
├── README.md                     # Project overview and quick start
├── digitalocean-deployment-plan.md  # Comprehensive deployment strategy
├── droplet/                      # Core deployment files (planned)
│   ├── cloud-init.yaml          # Main deployment script
│   ├── docker-compose.yml       # Service orchestration
│   └── scripts/                 # Helper scripts
├── packer/                       # Image building (planned)
├── validation/                   # DigitalOcean compliance (planned)
├── terraform/                    # Alternative IaC (planned)
└── docs/                        # User documentation (planned)
```

## Development Approach

### Repository Strategy
- **Independent repository**: Separate from main trigger.dev codebase
- **Version pinning**: Pin to stable trigger.dev Docker image versions (e.g., `ghcr.io/triggerdotdev/trigger.dev:v4.0.0`)
- **Conservative updates**: Test new trigger.dev versions before supporting
- **Personal project**: No upstream coordination required

### Target Configurations
- **Minimum**: c-4vcpu-8gb droplet ($48/month) for 50-100 concurrent tasks
- **Recommended**: c-8vcpu-16gb droplet ($96/month) for 200-500 concurrent tasks  
- **High-performance**: c-16vcpu-32gb droplet ($192/month) for 500-1000 concurrent tasks

## Implementation Phases

### Phase 1: Development (Week 1)
- Create cloud-init script for automatic service deployment
- Develop unified docker-compose.yml combining all services
- Implement secret generation and environment configuration
- Test single-droplet resource allocation

### Phase 2: Integration Testing (Week 2)  
- End-to-end task execution validation
- Service health checks and dependency management
- Resource monitoring and optimization
- SSL certificate automation with Let's Encrypt

### Phase 3: Marketplace Submission (Week 3)
- DigitalOcean marketplace image preparation
- Security hardening and compliance validation
- Documentation and support materials
- Vendor portal submission

## Key Technical Challenges

1. **Resource Contention**: Optimize 8+ services on single droplet
2. **Bootstrap Complexity**: Coordinate service startup order and dependencies  
3. **Secret Management**: Auto-generate secure secrets during deployment
4. **Database Initialization**: Automate schema setup and default data
5. **SSL Configuration**: Dynamic certificate generation based on domain

## Security Requirements

- No default passwords or SSH keys in marketplace image
- Auto-generated secrets with secure storage
- UFW firewall configured with minimal required ports (22, 80, 443, 8020)
- Docker socket security via proxy instead of direct access
- Compliance with DigitalOcean marketplace security standards

## Business Model

- **Revenue**: 75% of DigitalOcean marketplace customer payments
- **Target Market**: Small-medium businesses, developers migrating from platform limitations
- **Value Proposition**: True 1-click deployment with full Trigger.dev capabilities
- **Competitive Advantage**: 50-75% cost reduction vs managed platforms