from flask import Flask, request, jsonify
import base64
import os
import tempfile
from gradio_client import Client, handle_file
from flask_cors import CORS

app = Flask(__name__)
CORS(app)  # Handles OPTIONS/POST automatically
client_cache = {}


@app.route('/generate_alt_text', methods=['POST', 'OPTIONS'])
def generate_alt_text():
    if request.method == 'OPTIONS':
        return '', 204

    try:
        data = request.json
        image_base64 = data.get('image_base64')
        space_url = data.get('space_url', 'https://kirly-uni.hf.space')

        if not image_base64:
            return jsonify({'error': 'Missing image_base64'}), 400

        print(f"📥 Received request. Decoding image...")
        image_bytes = base64.b64decode(image_base64)

        with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as tmp:
            tmp.write(image_bytes)
            tmp_path = tmp.name

        try:
            if space_url not in client_cache:
                print(f"🔗 Connecting to Space: {space_url}")
                client_cache[space_url] = Client(space_url, verbose=False)

            client = client_cache[space_url]
            image_input = handle_file(tmp_path)

            print("📤 Calling Gradio API endpoint...")
            result = client.predict(image_input, api_name="/generate_caption")

            print(f"✅ Space returned: {result}")

            alt_text = str(result).strip()
            if isinstance(result, (list, tuple)) and len(result) > 0:
                alt_text = str(result[0]).strip()

            return jsonify({'alt_text': alt_text})

        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

    except Exception as e:
        print(f"❌ Python Server Error: {e}")
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=False, threaded=True)