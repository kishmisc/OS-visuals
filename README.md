Memory Allocation Visualizer - Full Project
=========================================

What's included:
- index.html (frontend)
- styles.css (styling + animations)
- script.js (all logic: contiguous, paging, segmentation + UI)
- app.py (simple Flask backend serving static files and optional API)
- requirements.txt

How to run locally:

1. Make sure you have Python 3.9+ and pip installed.

2. (Optional) Create a virtual environment:
   python -m venv venv
   source venv/bin/activate   # mac/linux
   venv\Scripts\activate    # windows

3. Install requirements:
   pip install -r requirements.txt

4. Run the Flask app:
   python app.py

5. Open your browser and go to:
   http://127.0.0.1:5000/

Notes:
- The frontend runs fully in the browser. The Flask app is optional and demonstrates simple API endpoints for initialization and allocation.
- Files are in the root of the project directory.
