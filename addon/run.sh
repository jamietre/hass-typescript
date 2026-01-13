#!/usr/bin/with-contenv bashio

set -e

bashio::log.info "Starting JavaScript Engine for Home Assistant..."

# Load configuration from add-on options (/data/options.json)
export HASS_TOKEN=$(bashio::config 'hass_token')
export SCRIPTS_DIR=$(bashio::config 'scripts_directory')
export LOG_LEVEL=$(bashio::config 'log_level')
export AUTO_GEN_TYPES=$(bashio::config 'auto_generate_types')
export TYPES_OUTPUT=$(bashio::config 'types_output_directory')

# Add-ons connect to HA via supervisor proxy
export HOMEASSISTANT_URL="http://supervisor/core"

# Ensure directories exist
mkdir -p "${SCRIPTS_DIR}"
mkdir -p "${TYPES_OUTPUT}"
mkdir -p /data/cache

bashio::log.info "Scripts directory: ${SCRIPTS_DIR}"
bashio::log.info "Types output: ${TYPES_OUTPUT}"
bashio::log.info "Auto-generate types: ${AUTO_GEN_TYPES}"

# Start the JavaScript engine
cd /app
exec node dist/index.js
