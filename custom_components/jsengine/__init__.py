"""JSEngine integration for Home Assistant."""
import logging
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers.aiohttp_client import async_get_clientsession

_LOGGER = logging.getLogger(__name__)
DOMAIN = "jsengine"


async def async_setup(hass: HomeAssistant, config: dict):
    """Set up the JSEngine integration."""

    # Add-on runs on Docker network, accessible via slug name
    addon_host = "http://addon_jsengine:8099"

    async def reload_scripts(call: ServiceCall):
        """Reload JavaScript scripts from configured directory."""
        session = async_get_clientsession(hass)
        try:
            async with session.post(f"{addon_host}/api/reload") as resp:
                if resp.status == 200:
                    data = await resp.json()
                    _LOGGER.info("Scripts reloaded: %s", data.get("message"))
                else:
                    error_text = await resp.text()
                    _LOGGER.error("Failed to reload scripts: %s", error_text)
        except Exception as e:
            _LOGGER.error("Error calling reload service: %s", e)

    async def regenerate_types(call: ServiceCall):
        """Regenerate TypeScript type definitions."""
        session = async_get_clientsession(hass)
        try:
            async with session.post(f"{addon_host}/api/regenerate-types") as resp:
                if resp.status == 200:
                    data = await resp.json()
                    _LOGGER.info("Types regenerated: %s", data.get("message"))
                else:
                    error_text = await resp.text()
                    _LOGGER.error("Failed to regenerate types: %s", error_text)
        except Exception as e:
            _LOGGER.error("Error calling regenerate service: %s", e)

    # Register services in HA
    hass.services.async_register(DOMAIN, "reload_scripts", reload_scripts)
    hass.services.async_register(DOMAIN, "regenerate_types", regenerate_types)

    _LOGGER.info("JSEngine integration loaded")
    return True
