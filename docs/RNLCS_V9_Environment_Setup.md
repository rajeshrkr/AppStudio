# RNLCS V9 environment configuration

1. Copy `backend/.env.example` to `backend/.env`.
2. Set the **Studio database** server, name, login, and password. This is the only SQL connection configured in `.env`.
3. Generate strong independent secrets for `JWT_SECRET`, `RNLCS_DATASOURCE_ENCRYPTION_KEY`, and `AI_CONFIG_ENCRYPTION_KEY`. Never commit the filled `.env` to source control or distribute it in a ZIP.
4. Set `CORS_ORIGINS` to the actual frontend URL. Use `DB_TRUST_SERVER_CERTIFICATE=false` with a valid SQL Server certificate outside local development.
5. Configure project SQL, mock database and REST API credentials through Studio's authenticated settings, not `.env`.
6. Keep `RNLCS_ENABLE_SQL_TEST=false` unless an authorized development test explicitly requires it.

The `.env.example` file is a **template**, not a working credential file. Backend runtime requires a JWT secret of at least 32 characters. The encryption keys are used by the corresponding services; use correctly formatted keys per those services and preserve them across restarts to retain access to encrypted credentials.
