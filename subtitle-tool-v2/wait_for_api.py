#!/usr/bin/env python3
import time
import requests

while True:
    try:
        r = requests.get('http://localhost:9882/status', timeout=5)
        data = r.json()
        print(f"{time.ctime()}: busy={data.get('busy')}, current={data.get('current_job', {}).get('segment_id')}")
        if not data.get('busy'):
            print('服务空闲了!')
            break
    except Exception as e:
        print(f'错误: {e}')
    time.sleep(10)