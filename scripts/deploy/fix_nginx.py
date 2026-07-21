import sys

# Read the current config
with open('/etc/nginx/conf.d/awkn.cn.conf', 'r') as f:
    content = f.read()

# The new locations to add
new_locations = '''
    location /subtitle/proxy/whisper/ {
        proxy_pass http://127.0.0.1:19002/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 10s;
        proxy_read_timeout 300s;
    }

    location /subtitle/proxy/speaker/ {
        proxy_pass http://127.0.0.1:19006/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 10s;
        proxy_read_timeout 300s;
    }

'''

# Find the location before which we want to insert
marker = '    location /subtitle/proxy/translate/ {'
if marker in content:
    content = content.replace(marker, new_locations + marker)
    with open('/etc/nginx/conf.d/awkn.cn.conf', 'w') as f:
        f.write(content)
    print('OK: Nginx config updated')
else:
    print('ERROR: Marker not found')
    sys.exit(1)
