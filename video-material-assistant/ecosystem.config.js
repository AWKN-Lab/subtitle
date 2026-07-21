module.exports = {
  apps: [
    {
      name: "baocong",
      script: "/opt/baocong/venv/bin/uvicorn",
      args: "main:app --host 0.0.0.0 --port 8000",
      cwd: "/opt/baocong",
      interpreter: "none",
      env: {
        PATH: "/opt/baocong/venv/bin:/usr/bin:/bin",
      },
      instances: 1,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 5000,
      watch: false,
      max_memory_restart: "512M",
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      error_file: "/opt/baocong/logs/error.log",
      out_file: "/opt/baocong/logs/out.log",
      merge_logs: true,
    },
  ],
};
