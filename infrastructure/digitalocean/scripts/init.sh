#!/bin/bash
set -e

echo "🚀 Initializing Trigger.dev DigitalOcean Infrastructure"
echo "========================================================"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check if required tools are installed
check_dependencies() {
    echo -e "${BLUE}Checking dependencies...${NC}"
    
    if ! command -v pulumi &> /dev/null; then
        echo -e "${RED}❌ Pulumi is not installed. Please install from https://www.pulumi.com/docs/get-started/install/${NC}"
        exit 1
    fi
    
    if ! command -v node &> /dev/null; then
        echo -e "${RED}❌ Node.js is not installed. Please install Node.js 18 or later${NC}"
        exit 1
    fi
    
    if ! command -v npm &> /dev/null; then
        echo -e "${RED}❌ npm is not installed${NC}"
        exit 1
    fi
    
    echo -e "${GREEN}✅ All dependencies found${NC}"
}

# Install npm dependencies
install_dependencies() {
    echo -e "${BLUE}Installing npm dependencies...${NC}"
    
    # Check if node_modules exists and package-lock.json is newer than package.json
    if [[ -d node_modules ]] && [[ package-lock.json -nt package.json ]]; then
        echo -e "${GREEN}✅ Dependencies already up to date${NC}"
    else
        npm install
        echo -e "${GREEN}✅ Dependencies installed${NC}"
    fi
}

# Initialize Pulumi project
init_pulumi() {
    echo -e "${BLUE}Initializing Pulumi project...${NC}"
    
    # Load environment variables if .env exists
    if [[ -f .env ]]; then
        source .env
        if [[ -n "$PULUMI_CONFIG_PASSPHRASE" ]]; then
            export PULUMI_CONFIG_PASSPHRASE="$PULUMI_CONFIG_PASSPHRASE"
            echo -e "${GREEN}✅ Pulumi passphrase loaded from .env${NC}"
        else
            echo -e "${RED}❌ PULUMI_CONFIG_PASSPHRASE not found in .env${NC}"
            echo -e "${YELLOW}Please run the script again or add PULUMI_CONFIG_PASSPHRASE to your .env file${NC}"
            exit 1
        fi
    else
        echo -e "${RED}❌ .env file not found. This should have been created by setup_env${NC}"
        exit 1
    fi
    
    # Initialize Pulumi stack if it doesn't exist
    if ! pulumi stack ls 2>/dev/null | grep -q "dev"; then
        echo -e "${BLUE}Creating new Pulumi stack 'dev'...${NC}"
        pulumi stack init dev --non-interactive
        echo -e "${GREEN}✅ Pulumi stack 'dev' created${NC}"
    else
        echo -e "${GREEN}✅ Pulumi stack 'dev' already exists${NC}"
    fi
}

# Check for .env file and help user configure
setup_env() {
    echo -e "${BLUE}Setting up environment configuration...${NC}"
    
    if [[ ! -f .env ]]; then
        echo -e "${YELLOW}⚠️  No .env file found. Creating from template...${NC}"
        cp .env.example .env
        
        # Generate a random passphrase for Pulumi if not provided
        RANDOM_PASSPHRASE=$(openssl rand -base64 32 2>/dev/null || head -c 32 /dev/urandom | base64)
        sed -i.bak "s/your-secure-passphrase-here/${RANDOM_PASSPHRASE}/" .env && rm .env.bak
        
        echo -e "${YELLOW}📝 Please edit .env file with your configuration:${NC}"
        echo -e "   ${RED}Required:${NC}"
        echo -e "   • DIGITALOCEAN_TOKEN - Your DigitalOcean API token"
        echo -e "   • PULUMI_CONFIG_PASSPHRASE - Auto-generated (keep this secure!)"
        echo -e "   ${BLUE}Optional:${NC}"
        echo -e "   • DIGITALOCEAN_REGION - Your preferred region (default: nyc1)"
        echo -e "   • APP_NAME - Application name (default: trigger-dev)"
        echo -e "   • DEPLOYMENT_MODE - quick-start, production, or custom (default: quick-start)"
        echo ""
        echo -e "${BLUE}💡 Get your DigitalOcean API token from: https://cloud.digitalocean.com/account/api/tokens${NC}"
        echo ""
        read -p "Press Enter after you've configured your .env file..."
    else
        echo -e "${GREEN}✅ .env file found${NC}"
        
        # Check if passphrase exists in .env
        source .env
        if [[ -z "$PULUMI_CONFIG_PASSPHRASE" ]]; then
            echo -e "${YELLOW}⚠️  No Pulumi passphrase found in .env. Generating one...${NC}"
            RANDOM_PASSPHRASE=$(openssl rand -base64 32 2>/dev/null || head -c 32 /dev/urandom | base64)
            echo "" >> .env
            echo "# Auto-generated Pulumi passphrase (keep this secure!)" >> .env
            echo "PULUMI_CONFIG_PASSPHRASE=${RANDOM_PASSPHRASE}" >> .env
            echo -e "${GREEN}✅ Added PULUMI_CONFIG_PASSPHRASE to .env${NC}"
        fi
    fi
}

# Validate configuration
validate_config() {
    echo -e "${BLUE}Validating configuration...${NC}"
    
    source .env
    
    if [[ -z "$DIGITALOCEAN_TOKEN" ]]; then
        echo -e "${RED}❌ DIGITALOCEAN_TOKEN is not set in .env file${NC}"
        exit 1
    fi
    
    if [[ -z "$PULUMI_CONFIG_PASSPHRASE" ]]; then
        echo -e "${RED}❌ PULUMI_CONFIG_PASSPHRASE is not set in .env file${NC}"
        echo -e "${YELLOW}Please add a passphrase to your .env file for Pulumi state encryption${NC}"
        exit 1
    fi
    
    # Export the passphrase for Pulumi to use
    export PULUMI_CONFIG_PASSPHRASE="$PULUMI_CONFIG_PASSPHRASE"
    
    # Set Pulumi config (these will overwrite existing values)
    pulumi config set digitalocean:token "$DIGITALOCEAN_TOKEN" --secret
    pulumi config set region "${DIGITALOCEAN_REGION:-nyc1}"
    pulumi config set appName "${APP_NAME:-trigger-dev}"
    pulumi config set deploymentMode "${DEPLOYMENT_MODE:-quick-start}"
    pulumi config set environment "${ENVIRONMENT:-development}"
    
    # Handle domain configuration (remove if empty, set if provided)
    if [[ -n "$APP_DOMAIN" ]]; then
        pulumi config set domain "$APP_DOMAIN"
    else
        # Remove domain config if APP_DOMAIN is not set (makes script truly idempotent)
        pulumi config rm domain 2>/dev/null || true
    fi
    
    echo -e "${GREEN}✅ Configuration validated${NC}"
}

# Build TypeScript
build_project() {
    echo -e "${BLUE}Building TypeScript project...${NC}"
    
    # Check if dist directory exists and is newer than src directory
    if [[ -d dist ]] && [[ dist -nt src ]]; then
        echo -e "${GREEN}✅ Project already built and up to date${NC}"
    else
        npm run build
        echo -e "${GREEN}✅ Project built${NC}"
    fi
}

# Main execution
main() {
    echo -e "${BLUE}Starting initialization...${NC}"
    echo ""
    
    check_dependencies
    install_dependencies
    setup_env           # Setup .env BEFORE initializing Pulumi
    init_pulumi         # Now Pulumi can use the passphrase from .env
    validate_config
    build_project
    
    echo ""
    echo -e "${GREEN}🎉 Initialization complete!${NC}"
    echo ""
    echo -e "${BLUE}Next steps:${NC}"
    echo "  1. Review your configuration: cat .env"
    echo "  2. Deploy infrastructure: npm run deploy"
    echo "  3. Or preview changes first: npm run preview"
    echo ""
    echo -e "${YELLOW}💡 For help: npm run --silent help${NC}"
}

main "$@"