#!/usr/bin/env bash
set -e

# ======================================================
# Finance Tracker — Initial Setup Script
# ======================================================

GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}🔧 Running initial setup for Finance Tracker...${NC}"

# 1. Install dependencies
echo -e "${CYAN}📦 Installing npm dependencies...${NC}"
npm install

# 2. Run Database Migrations
echo -e "${CYAN}🗄️ Running SQLite database migrations...${NC}"
npm run db:migrate -w packages/api

# 3. Seed Sample Data
echo -e "${CYAN}🌱 Seeding database with initial sample data...${NC}"
npm run db:seed -w packages/api

echo -e "${GREEN}======================================================${NC}"
echo -e "${GREEN}✓ Setup complete! Run ./start.sh to launch the app.${NC}"
echo -e "${GREEN}======================================================${NC}"
