#!/bin/bash
set -e

echo "🚀 Deploying Trigger.dev to DigitalOcean"
echo "======================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check if project is initialized
check_initialization() {
    echo -e "${BLUE}Checking project initialization...${NC}"
    
    if [[ ! -f .env ]]; then
        echo -e "${RED}❌ Project not initialized. Run: npm run init${NC}"
        exit 1
    fi
    
    # Check if dotenv-cli is available
    if ! command -v npx &> /dev/null || ! npx dotenv --version &> /dev/null; then
        echo -e "${RED}❌ dotenv-cli not found. Run: npm install${NC}"
        exit 1
    fi
    
    # Test that required variables exist in .env
    if ! grep -q "PULUMI_CONFIG_PASSPHRASE" .env; then
        echo -e "${RED}❌ PULUMI_CONFIG_PASSPHRASE not found in .env file${NC}"
        exit 1
    fi
    
    if [[ ! -d node_modules ]]; then
        echo -e "${RED}❌ Dependencies not installed. Run: npm install${NC}"
        exit 1
    fi
    
    if ! pulumi stack ls | grep -q "dev"; then
        echo -e "${RED}❌ Pulumi stack not found. Run: npm run init${NC}"
        exit 1
    fi
    
    echo -e "${GREEN}✅ Project is initialized${NC}"
}

# Build project
build_project() {
    echo -e "${BLUE}Building project...${NC}"
    npm run build
    echo -e "${GREEN}✅ Project built${NC}"
}

# Preview changes (optional)
preview_changes() {
    if [[ "$1" == "--preview" || "$1" == "-p" ]]; then
        echo -e "${BLUE}Previewing changes...${NC}"
        pulumi preview
        echo ""
        read -p "Continue with deployment? (y/N): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            echo -e "${YELLOW}Deployment cancelled${NC}"
            exit 0
        fi
    fi
}

# Deploy infrastructure
deploy_infrastructure() {
    echo -e "${BLUE}Deploying infrastructure...${NC}"
    echo "This may take 10-15 minutes..."
    echo ""
    
    # Run pulumi up
    if pulumi up --yes; then
        echo -e "${GREEN}✅ Deployment successful!${NC}"
    else
        echo -e "${RED}❌ Deployment failed${NC}"
        exit 1
    fi
}

# Show deployment info
show_deployment_info() {
    echo -e "${BLUE}Fetching deployment information...${NC}"
    echo ""
    
    # Get deployment info output
    if pulumi stack output deploymentInfo 2>/dev/null; then
        echo ""
    else
        echo -e "${YELLOW}⚠️  Deployment info not available yet. Infrastructure may still be starting up.${NC}"
        echo ""
        echo -e "${BLUE}You can check the status with:${NC}"
        echo "  - pulumi stack output appUrl"
        echo "  - pulumi stack output dropletIp"
        echo ""
    fi
    
    # Show useful commands
    echo -e "${BLUE}Useful commands:${NC}"
    echo "  - Check app status: pulumi stack output"
    echo "  - View logs: pulumi logs --follow"
    echo "  - SSH to droplet: ssh root@\$(pulumi stack output dropletIp)"
    echo "  - Update deployment: npm run deploy"
    echo "  - Destroy infrastructure: npm run destroy"
}

# Save environment file
save_env_file() {
    echo -e "${BLUE}Generating environment file...${NC}"
    
    if pulumi stack output envFile > .env.generated 2>/dev/null; then
        echo -e "${GREEN}✅ Environment file saved as .env.generated${NC}"
        echo -e "${BLUE}💡 You can use this file to configure your trigger.dev application${NC}"
    else
        echo -e "${YELLOW}⚠️  Could not generate environment file. Infrastructure may still be initializing.${NC}"
    fi
}

# Main execution
main() {
    echo -e "${BLUE}Starting deployment...${NC}"
    echo ""
    
    check_initialization
    build_project
    preview_changes "$1"
    deploy_infrastructure
    show_deployment_info
    save_env_file
    
    echo ""
    echo -e "${GREEN}🎉 Deployment complete!${NC}"
    echo ""
    echo -e "${YELLOW}📖 Next steps:${NC}"
    echo "  1. Wait 2-3 minutes for services to fully start"
    echo "  2. Visit your application URL (shown above)"
    echo "  3. Complete the trigger.dev setup wizard"
    echo "  4. Create your first trigger!"
    echo ""
    echo -e "${BLUE}💡 Need help? Visit https://docs.trigger.dev${NC}"
}

main "$@"