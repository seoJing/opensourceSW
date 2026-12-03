#!/usr/bin/env bash
set -eu

port=${PORT:-10000}
if [[ ! $port =~ ^[1-9][0-9]{3,4}$ ]] || (( port < 1024 || port > 65535 || port == 8080 )); then
    echo "PORT must be between 1024 and 65535 and differ from the internal port 8080." >&2
    exit 1
fi

: "${SPRING_DATASOURCE_URL:?Set the internal PostgreSQL JDBC URL}"
: "${SPRING_DATASOURCE_USERNAME:?Set the PostgreSQL username}"
: "${SPRING_DATASOURCE_PASSWORD:?Set the PostgreSQL password}"

export SERVER_ADDRESS=127.0.0.1 SERVER_PORT=8080 SESSION_COOKIE_SECURE=true
export SERVER_FORWARDHEADERSSTRATEGY=native
export SERVER_TOMCAT_REMOTEIP_INTERNALPROXIES='127\.0\.0\.1'
export MANAGEMENT_ENDPOINT_HEALTH_PROBES_ENABLED=true
export MANAGEMENT_ENDPOINT_HEALTH_GROUP_READINESS_INCLUDE=readinessState,db

sed "s/__PORT__/$port/" /app/nginx.conf.template > /tmp/nginx.conf
nginx -e stderr -t -c /tmp/nginx.conf

stop_children() {
    kill -QUIT "$nginx_pid" 2>/dev/null || true
    kill -TERM "$java_pid" 2>/dev/null || true
    wait "$nginx_pid" || true
    wait "$java_pid" || true
}

java -jar /app/app.jar &
java_pid=$!
nginx -e stderr -c /tmp/nginx.conf -g 'daemon off;' &
nginx_pid=$!
trap 'stop_children; exit 0' TERM INT

status=0
wait -n "$java_pid" "$nginx_pid" || status=$?
echo "A web service process exited with status $status." >&2
stop_children
exit "$(( status == 0 ? 1 : status ))"
