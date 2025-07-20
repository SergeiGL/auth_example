-- This script creates the 'users' table with the schema

CREATE TABLE IF NOT EXISTS users (
    -- Core user identifiers
    id UUID PRIMARY KEY NOT NULL DEFAULT gen_random_uuid(),
    name VARCHAR(255),
    email TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Authentication-specific fields
    password_hash TEXT, -- For local 'email' authentication
    google_id VARCHAR(255) UNIQUE, -- For Google OAuth

    -- Boolean flags for authentication methods
    is_local_auth BOOLEAN NOT NULL DEFAULT FALSE,
    is_google_auth BOOLEAN NOT NULL DEFAULT FALSE,

    -- Constraint to ensure every user has at least one authentication method.
    -- When inserting a new user, you must explicitly set one of these booleans to TRUE.
    CONSTRAINT chk_at_least_one_auth CHECK (is_local_auth = TRUE OR is_google_auth = TRUE)
);

-- Create indexes for faster lookups on foreign keys and boolean flags.
CREATE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_local_auth ON users(is_local_auth) WHERE is_local_auth = TRUE;
CREATE INDEX IF NOT EXISTS idx_users_google_auth ON users(is_google_auth) WHERE is_google_auth = TRUE;

