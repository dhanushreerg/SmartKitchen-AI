// Unit tests inject fakes for every database call, but importing server modules
// requires DATABASE_URL to exist. This dummy value is never connected to.
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@127.0.0.1:5432/app_db";
