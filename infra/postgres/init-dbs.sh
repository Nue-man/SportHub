#!/bin/sh
set -eu

# Creates 7 isolated logical PostgreSQL databases with dedicated least-privilege users.
# No component may access another component's database.

create_db_and_user() {
  db_name="$1"
  db_user="$2"
  db_pass="$3"

  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    DO \$\$
    BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${db_user}') THEN
        CREATE ROLE ${db_user} WITH LOGIN PASSWORD '${db_pass}';
      END IF;
    END
    \$\$;
    SELECT 'CREATE DATABASE ${db_name} OWNER ${db_user}'
      WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${db_name}')\gexec
    REVOKE ALL ON DATABASE ${db_name} FROM PUBLIC;
    GRANT ALL PRIVILEGES ON DATABASE ${db_name} TO ${db_user};
EOSQL
}

create_db_and_user "keycloak" "keycloak_user" "${KEYCLOAK_DB_PASSWORD}"
create_db_and_user "sporthub_member" "member_user" "${MEMBER_DB_PASSWORD}"
create_db_and_user "sporthub_lifecycle" "lifecycle_user" "${LIFECYCLE_DB_PASSWORD}"
create_db_and_user "sporthub_billing" "billing_user" "${BILLING_DB_PASSWORD}"
create_db_and_user "sporthub_payment" "payment_user" "${PAYMENT_DB_PASSWORD}"
create_db_and_user "sporthub_notification" "notification_user" "${NOTIFICATION_DB_PASSWORD}"
create_db_and_user "sporthub_report" "report_user" "${REPORT_DB_PASSWORD}"
