#!/bin/bash
set -e

echo "🗑️  Destroying Trigger.dev Infrastructure"
echo "========================================"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Warning message
show_warning() {
    echo -e "${RED}⚠️  WARNING: This will destroy ALL infrastructure resources!${NC}"
    echo -e "${YELLOW}This includes:${NC}"
    echo "  - DigitalOcean App Platform application"
    echo "  - Managed databases (PostgreSQL, Redis)"
    echo "  - Docker proxy droplet"
    echo "  - VPC and networking resources"
    echo "  - ALL DATA WILL BE LOST!"
    echo ""
}

# Confirm destruction
confirm_destruction() {
    echo -e "${BLUE}Are you sure you want to continue?${NC}"
    read -p "Type 'yes' to confirm: " confirmation
    
    if [[ "$confirmation" != "yes" ]]; then
        echo -e "${GREEN}Operation cancelled${NC}"
        exit 0
    fi
}

# Check if stack exists
check_stack() {
    # Check environment loading capability
    if [[ -f .env ]] && command -v npx &> /dev/null && npx dotenv --version &> /dev/null; then
        # Use dotenv-cli for consistent environment loading
        if ! npx dotenv -e .env pulumi stack ls 2>/dev/null | grep -q "dev"; then
            echo -e "${YELLOW}No stack found to destroy${NC}"
            exit 0
        fi
    else
        # Fallback to direct pulumi command
        if ! pulumi stack ls 2>/dev/null | grep -q "dev"; then
            echo -e "${YELLOW}No stack found to destroy${NC}"
            exit 0
        fi
    fi
}

# Show current resources
show_resources() {
    echo -e "${BLUE}Current resources:${NC}"
    pulumi stack --show-urns 2>/dev/null || echo "Could not list resources"
    echo ""
}

# Destroy infrastructure
destroy_infrastructure() {
    echo -e "${BLUE}Destroying infrastructure...${NC}"
    echo "This may take 5-10 minutes..."
    echo ""
    
    # Use dotenv-cli if available, otherwise fallback to direct pulumi command
    if [[ -f .env ]] && command -v npx &> /dev/null && npx dotenv --version &> /dev/null; then
        if npx dotenv -e .env pulumi destroy --yes; then
            echo -e "${GREEN}✅ Infrastructure destroyed successfully${NC}"
        else
            echo -e "${RED}❌ Destruction failed${NC}"
            echo -e "${YELLOW}You may need to manually clean up some resources${NC}"
            exit 1
        fi
    else
        if pulumi destroy --yes; then
            echo -e "${GREEN}✅ Infrastructure destroyed successfully${NC}"
        else
            echo -e "${RED}❌ Destruction failed${NC}"
            echo -e "${YELLOW}You may need to manually clean up some resources${NC}"
            exit 1
        fi
    fi
}

# Clean up local files
cleanup_local() {
    echo -e "${BLUE}Cleaning up local files...${NC}"
    
    # Remove generated files
    rm -f .env.generated
    rm -f pulumi.log
    
    # Ask about removing .env
    read -p "Remove .env file? (y/N): " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        rm -f .env
        echo -e "${GREEN}✅ .env file removed${NC}"
    else
        echo -e "${BLUE}💡 .env file kept for future use${NC}"
    fi
    
    echo -e "${GREEN}✅ Local cleanup complete${NC}"
}

# Remove Pulumi stack
remove_stack() {
    read -p "Remove Pulumi stack? (y/N): " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        pulumi stack rm dev --yes
        echo -e "${GREEN}✅ Pulumi stack removed${NC}"
    else
        echo -e "${BLUE}💡 Pulumi stack kept${NC}"
    fi
}

# Final message
show_final_message() {
    echo ""
    echo -e "${GREEN}🧹 Cleanup complete!${NC}"
    echo ""
    echo -e "${BLUE}To redeploy in the future:${NC}"
    echo "  1. npm run init"
    echo "  2. npm run deploy"
    echo ""
    echo -e "${YELLOW}Remember to check your DigitalOcean account to ensure all resources were removed.${NC}"
}

# Main execution
main() {
    show_warning
    confirm_destruction
    check_stack
    show_resources
    destroy_infrastructure
    cleanup_local
    remove_stack
    show_final_message
}

# Check for --force flag
if [[ "$1" == "--force" ]]; then
    echo -e "${RED}Force mode enabled - skipping confirmations${NC}"
    check_stack
    pulumi destroy --yes
    rm -f .env.generated pulumi.log
    echo -e "${GREEN}Force destruction complete${NC}"
    exit 0
fi

main "$@"