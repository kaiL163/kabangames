set -eu
umask 077
if [ ! -s /shared/key ]; then
  od -An -N32 -tx1 /dev/urandom | tr -d ' \n' >/shared/new
  chmod 444 /shared/new
  mv /shared/new /shared/key
fi
local_ip=$(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<NF;i++) if($i=="src") print $(i+1); exit}')
public_ip=$(getent ahostsv4 "$TURN_HOST" | awk 'NR==1{print $1}')
test -n "$local_ip" && test -n "$public_ip"
cat >/tmp/turn.conf <<EOF
realm=$TURN_HOST
listening-ip=$local_ip
relay-ip=$local_ip
external-ip=$public_ip/$local_ip
listening-port=3478
min-port=49160
max-port=49415
fingerprint
use-auth-secret
static-auth-secret=$(cat /shared/key)
no-cli
no-tls
no-dtls
no-tcp-relay
no-multicast-peers
no-software-attribute
no-rfc5780
stale-nonce=600
user-quota=36
total-quota=240
max-bps=1500000
bps-capacity=40000000
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=224.0.0.0-255.255.255.255
denied-peer-ip=::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
log-file=stdout
simple-log
pidfile=/tmp/turn.pid
EOF
chown turnserver /tmp/turn.conf
exec setpriv --reuid=turnserver --regid=turnserver --clear-groups turnserver -c /tmp/turn.conf
