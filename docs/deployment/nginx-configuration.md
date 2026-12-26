# Nginx Integration Configuration (`/pdfeditor/`)

## Reverse Proxy Architecture

```mermaid
flowchart LR
    Internet["HTTPS Client (https://shashankbisht.com/pdfeditor/)"] -->|443 TLS 1.2/1.3| HostNginx["Host Nginx (shashankbisht.conf)"]
    HostNginx -->|"/pdfeditor/api/ -> proxy_pass http://pdfeditor_prod_api/api/"| BE["127.0.0.1:8402 (FastAPI)"]
    HostNginx -->|"/pdfeditor/ -> proxy_pass http://pdfeditor_prod_frontend"| FE["127.0.0.1:8401 (SPA Nginx)"]
    HostNginx -->|"/"| Portfolio["127.0.0.1:3001-3003"]
    HostNginx -->|"/admin/db/"| PgAdmin["127.0.0.1:8080"]
```

## Required Minimal Additions to `MrShashankBisht/nginx`

1. **`conf.d/upstreams.conf`:**
   ```nginx
   upstream pdfeditor_prod_frontend {
       server 127.0.0.1:8401;
   }
   upstream pdfeditor_prod_api {
       server 127.0.0.1:8402;
   }
   ```
2. **`sites-available/shashankbisht.conf` (inside the 443 server block):**
   ```nginx
   location = /pdfeditor {
       return 301 /pdfeditor/;
   }

   location /pdfeditor/api/ {
       proxy_pass http://pdfeditor_prod_api/api/;
       include /etc/nginx/snippets/proxy-headers.conf;
       proxy_set_header X-Forwarded-Prefix /pdfeditor;

       client_max_body_size 100M;
       proxy_read_timeout 300s;
       proxy_send_timeout 300s;
   }

   location /pdfeditor/ {
       proxy_pass http://pdfeditor_prod_frontend;
       include /etc/nginx/snippets/proxy-headers.conf;
   }
   ```

## Safe Reload & Rollback

```bash
sudo cp -a /etc/nginx /var/backups/nginx-pdfeditor-$(date +%Y%m%d%H%M%S)
sudo nginx -t && sudo systemctl reload nginx
```
