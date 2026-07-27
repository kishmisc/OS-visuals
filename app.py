from flask import Flask, send_from_directory, request, jsonify
import os

app = Flask(__name__, static_folder='.', template_folder='.')

# Serve static files (index.html, styles.css, script.js)
@app.route('/')
def index():
    return send_from_directory('.', 'start.html')

@app.route('/<path:filename>')
def static_files(filename):
    if os.path.exists(filename):
        return send_from_directory('.', filename)
    return '', 404

# Global state
state = {
    'totalMemory': 1024,
    'blockSize': 64,
    'memory': [],
    'processes': []
}

# Initialize memory
@app.route('/api/init', methods=['POST'])
def api_init():
    data = request.json or {}
    total = int(data.get('totalMemory', 1024))
    block = int(data.get('blockSize', 64))
    state['totalMemory'] = total
    state['blockSize'] = block
    state['memory'] = [
        {'start': i, 'size': block, 'free': True, 'pid': None}
        for i in range(0, total, block)
    ]
    state['processes'] = []
    return jsonify({'status': 'ok', 'totalMemory': total, 'blockSize': block})

# Allocate process (first-fit)
@app.route('/api/allocate', methods=['POST'])
def api_allocate():
    data = request.json or {}
    pid = data.get('pid')
    size = int(data.get('size', 0))
    if not pid or size <= 0:
        return jsonify({'status': 'error', 'message': 'invalid'}), 400

    required = -(-size // state['blockSize'])  # ceil division
    mem = state['memory']
    candidates = []
    count = 0
    start = 0

    for i in range(len(mem)):
        if mem[i]['free']:
            if count == 0:
                start = i
            count += 1
        else:
            if count > 0:
                candidates.append({'start': start, 'length': count})
            count = 0
    if count > 0:
        candidates.append({'start': start, 'length': count})

    sel = None
    for c in candidates:
        if c['length'] >= required:
            sel = c
            break

    if not sel:
        return jsonify({'status': 'error', 'message': 'no_space'}), 400

    for i in range(sel['start'], sel['start'] + required):
        mem[i]['free'] = False
        mem[i]['pid'] = pid

    state['processes'].append({'pid': pid, 'size': size})
    return jsonify({'status': 'ok'})

# Remove process
@app.route('/api/remove', methods=['POST'])
def api_remove():
    data = request.json or {}
    pid = data.get('pid')
    if not pid:
        return jsonify({'status': 'error', 'message': 'invalid'}), 400

    mem = state['memory']
    removed = False
    for block in mem:
        if block['pid'] == pid:
            block['free'] = True
            block['pid'] = None
            removed = True

    state['processes'] = [p for p in state['processes'] if p['pid'] != pid]

    if not removed:
        return jsonify({'status': 'error', 'message': 'not_found'}), 404
    return jsonify({'status': 'ok'})

# Get current state
@app.route('/api/state', methods=['GET'])
def api_state():
    return jsonify(state)

# Analytics endpoint (optional)
@app.route('/api/analytics', methods=['GET'])
def api_analytics():
    used_blocks = sum(1 for b in state['memory'] if not b['free'])
    total_blocks = len(state['memory'])
    utilization = (used_blocks / total_blocks * 100) if total_blocks else 0
    fragmentation = sum(1 for b in state['memory'] if b['free'])
    return jsonify({
        'utilization': utilization,
        'usedBlocks': used_blocks,
        'totalBlocks': total_blocks,
        'fragmentation': fragmentation,
        'activeProcesses': len(state['processes'])
    })

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)