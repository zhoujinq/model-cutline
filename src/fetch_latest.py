"""抓取 2026-11-04 最新快照。只访问 AA 与 AIHOT，不调用任何 LLM 接口。"""
import os, sys, json, urllib.request

TMP = os.environ.get('TEMP', r'C:\Users\gavinzhou\AppData\Local\Temp')
KEY = os.environ.get('AA_API_KEY', '')
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')

if not KEY:
    print('ERR: AA_API_KEY not set'); sys.exit(1)


def fetch(url, name, headers=None, binary=False):
    h = {'User-Agent': UA, 'Accept': '*/*'}
    h.update(headers or {})
    req = urllib.request.Request(url, headers=h)
    with urllib.request.urlopen(req, timeout=90) as r:
        data = r.read()
    path = os.path.join(TMP, name)
    with open(path, 'wb') as f:
        f.write(data)
    print('%-14s %9d bytes  <- %s' % (name, len(data), url))
    return data


def main():
    fetch('https://artificialanalysis.ai/leaderboards/models', 'board3.html')
    for p in (1, 2, 3, 4):
        url = 'https://artificialanalysis.ai/api/v2/language/models/free?page=%d' % p
        raw = fetch(url, 'a3_%d.json' % p, {'x-api-key': KEY})
        j = json.loads(raw.decode('utf-8'))
        print('   page %d: %d models' % (p, len(j.get('data', []))))
    fetch('https://aihot.news/leaderboard', 'aihot3.html')


if __name__ == '__main__':
    main()
