"""
MongoDB connection helper.
Provides a module-level client and a get_db() accessor so the connection
is reused across the worker's lifetime.
"""
import logging
from typing import Optional

import pymongo
from pymongo.database import Database
from pymongo.errors import ConnectionFailure

from .config import Config

logger = logging.getLogger(__name__)

_client: Optional[pymongo.MongoClient] = None


def get_client() -> pymongo.MongoClient:
    """Return (and lazily create) the shared MongoClient."""
    global _client
    if _client is None:
        logger.info("Connecting to MongoDB at %s", Config.MONGODB_URI)
        _client = pymongo.MongoClient(
            Config.MONGODB_URI,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
        )
        # Trigger a real connection check
        try:
            _client.admin.command("ping")
            logger.info("MongoDB connection established.")
        except ConnectionFailure as exc:
            logger.error("Cannot reach MongoDB: %s", exc)
            raise
    return _client


def get_db() -> Database:
    """Return the configured database."""
    return get_client()[Config.db_name()]


def close_client() -> None:
    """Close the MongoClient on shutdown."""
    global _client
    if _client is not None:
        _client.close()
        _client = None
        logger.info("MongoDB connection closed.")
