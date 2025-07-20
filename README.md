# Auth Project - Full Stack Authentication System

A template authentication system built with Rust (Axum) backend and Next.js frontend, featuring email verification, Google OAuth, and JWT-based authentication.

## Tech Stack

- **Backend**: Rust with Axum framework
- **Frontend**: Next.js 15 with React 19
- **Database**: PostgreSQL
- **Authentication**: JWT tokens, Google OAuth, Email verification
- **Containerization**: Docker & Docker Compose

## Quick Start

1. **Clone and setup environment**:

   ```bash
   git clone <your-repo-url>
   cd <project-directory>
   cp .env.example .env
   ```

2. **Configure environment variables** (see detailed guide below)

3. **Start with Docker Compose**:

   ```bash
   docker-compose up --build
   ```

4. **Access the application**:

   http://localhost:3000

## Detailed Environment (.env file) Setup Guide

### 1. JWT Secret Generation

Generate a secure JWT secret:

**Option 1 - Using OpenSSL**:

```bash
openssl rand -base64 32
```

**Option 2 - Just a random string like this:**

```bash
QUy7EslElV8zzEtOo0oGie6kWBzr2fDKYwDeWRVIuE
```

### 2. Database Setup

The PostgreSQL database is automatically configured via Docker Compose. Choose any secure credentials:

```env
POSTGRES_USER=auth_user
POSTGRES_PASSWORD=db_password
POSTGRES_DB=auth_database
DATABASE_URL=postgres://auth_user:db_password@localhost:5432/auth_database
```

### 3. Email Configuration (Gmail)

**Step-by-step Gmail setup**:

1. **Enable 2FA**: Go to myaccount.google.com > Security > 2-Step Verification
2. **Generate App Password**:
   - Go to myaccount.google.com > Search for "App passwords"
   - Enter any app name
   - Copy the 16-character password
3. **Configure environment**:
   ```env
   SMTP_SERVER=smtp.gmail.com
   SMTP_USERNAME=your-actual-email@gmail.com (the same as the one you generated password with)
   SMTP_PASSWORD=abcdefghijklmnop  # 16-character app password
   ```

### 4. Google OAuth Setup

**Consult this guide:**
https://youtu.be/D8DMj2lQMwo?si=zadigfFRwdH-S84P

**Info needed**:

1. **Application type**: Web app
2. **Redirect URIs**: `http://localhost:8080/auth/google/callback`
