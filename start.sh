#!/usr/bin/env bash
set -e

# ======================================================
# Finance Tracker — Application Startup Script
# ======================================================

CYAN='\033[0;36m'
GREEN='\033[0;32m'
PURPLE='\033[0;35m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${PURPLE}"
echo "======================================================"
echo "          FINANCE TRACKER — APP LAUNCHER             "
echo "======================================================"
echo -e "${NC}"

# Check Node.js installation
if ! command -v node &>/dev/null; then
  echo -e "${YELLOW}[ERROR] Node.js is not installed. Please install Node.js (v18+) to proceed.${NC}"
  exit 1
fi

# Cleanup handler on Exit or Ctrl+C (SIGINT / SIGTERM / EXIT)
cleanup() {
  # Prevent double cleanup recursion
  trap - SIGINT SIGTERM EXIT
  echo ""
  echo -e "${YELLOW}🛑 Shutting down Finance Tracker services...${NC}"

  # Kill background process group / children if any
  pkill -P $$ 2>/dev/null || true

  # Kill any processes still listening on ports 3001, 5173, 5174
  if command -v fuser &>/dev/null; then
    fuser -k 3001/tcp 5173/tcp 5174/tcp 2>/dev/null || true
  fi

  echo -e "${GREEN}✓ All services stopped cleanly. Goodbye!${NC}"
  exit 0
}

# Trap INT, TERM, EXIT
trap cleanup SIGINT SIGTERM EXIT

MODE="${1:-dev}"

if [ "$MODE" = "prod" ] || [ "$MODE" = "--prod" ]; then
  echo -e "${CYAN}🚀 Building and starting in PRODUCTION mode...${NC}"
  npm run build
  echo -e "${GREEN}✓ Production build complete.${NC}"
  echo -e "${GREEN}Starting backend API on port 3001...${NC}"
  npm start
else
  echo -e "${CYAN}⚡ Starting Finance Tracker in DEVELOPMENT mode...${NC}"
  echo -e "${GREEN}Web App:   http://localhost:5173${NC}"
  echo -e "${GREEN}REST API:  http://localhost:3001/api${NC}"
  echo -e "${GREEN}API Docs:  http://localhost:3001/api/docs${NC}"
  echo -e "${YELLOW}Default Credentials:${NC} Username: ${GREEN}admin${NC} | Password: ${GREEN}Admin@2024!${NC}"
  echo -e "${YELLOW}Press Ctrl+C at any time to stop and exit cleanly.${NC}"
  echo ""

  # Run dev with --kill-others (-k) flag so Ctrl+C or any exit immediately stops both processes
  npx concurrently -k -n api,web -c blue,green "npm run dev -w packages/api" "npm run dev -w packages/web"
fi
