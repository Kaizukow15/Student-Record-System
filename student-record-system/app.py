import json
import os
import threading
import webbrowser
from flask import Flask, jsonify, request, render_template, send_from_directory

app = Flask(__name__)

DATA_FILE = os.path.join(os.path.dirname(__file__), 'data.json')

# ─── DATA STORE ───────────────────────────────────────────────────

def load_data():
    """Load students and subjects from the JSON file."""
    if not os.path.exists(DATA_FILE):
        return [], []
    with open(DATA_FILE, 'r', encoding='utf-8') as f:
        data = json.load(f)
    return data.get('students', []), data.get('subjects', [])

def save_data(students, subjects):
    """Persist students and subjects to the JSON file."""
    with open(DATA_FILE, 'w', encoding='utf-8') as f:
        json.dump({'students': students, 'subjects': subjects}, f, indent=2, ensure_ascii=False)


# ─── GRADE CALCULATION LOGIC (Python equivalents of JS functions) ──

def calc_avg(student):
    """
    Calculate the average grade for a student.
    Returns 0 if no valid grades exist.
    Any average above 3.00 is treated as 5.00 (failing).
    """
    subjects = student.get('subjects', [])
    if not subjects:
        return 0
    valid = []
    for s in subjects:
        grade = s.get('grade', 'N/A')
        if grade and grade != 'N/A':
            try:
                valid.append(float(grade))
            except ValueError:
                pass
    if not valid:
        return 0
    avg = round(sum(valid) / len(valid), 2)
    return 5.00 if avg > 3.00 else avg


def has_inc_grade(student):
    """Return True if any subject is missing a grade (Incomplete)."""
    subjects = student.get('subjects', [])
    if not subjects:
        return True
    for s in subjects:
        grade = s.get('grade', 'N/A')
        if not grade or grade == 'N/A':
            return True
        try:
            float(grade)
        except ValueError:
            return True
    return False


def get_remarks(avg, inc):
    """Return remarks label and CSS class for a student."""
    if inc or avg == 0:
        return {'label': 'INC', 'cls': 'badge-inc'}
    if avg > 3.00:
        return {'label': 'Fail', 'cls': 'badge-fail'}
    return {'label': 'Pass', 'cls': 'badge-pass'}


def fmt_avg(avg):
    """Format the average grade for display."""
    if not avg or avg == 0:
        return '—'
    return f'{float(avg):.2f}'


def update_stats(students):
    """
    Compute dashboard statistics.
    Python equivalent of the JS updateStats() function.
    """
    total = len(students)
    passing = sum(1 for s in students if 0 < calc_avg(s) <= 3.00)
    failing = sum(1 for s in students if calc_avg(s) == 5.00)
    valid = [s for s in students if calc_avg(s) > 0]
    avg_all = round(sum(calc_avg(s) for s in valid) / len(valid), 2) if valid else None
    return {
        'total': total,
        'passing': passing,
        'failing': failing,
        'avg_all': fmt_avg(avg_all) if avg_all is not None else '—',
    }


# ─── ROUTES ───────────────────────────────────────────────────────

@app.route('/')
def index():
    """Serve the main HTML page."""
    return render_template('index.html')


@app.route('/api/data', methods=['GET'])
def get_data():
    """Return all students and subjects with computed stats."""
    students, subjects = load_data()
    # Enrich each student with computed avg and remarks
    enriched = []
    for s in students:
        avg = calc_avg(s)
        inc = has_inc_grade(s)
        rem = get_remarks(avg, inc)
        enriched.append({**s, 'avg': fmt_avg(avg), 'remarks': rem})
    return jsonify({
        'students': enriched,
        'subjects': subjects,
        'stats': update_stats(students),
    })


@app.route('/api/students', methods=['POST'])
def add_student():
    """
    Add a new student.
    Python equivalent of JS saveStudent().
    """
    students, subjects = load_data()
    body = request.get_json()
    name = (body.get('name') or '').strip()
    student_id = (body.get('id') or '').strip()
    program = (body.get('program') or '').strip()
    student_subjects = body.get('subjects', [])

    if not name or not student_id or not program:
        return jsonify({'error': '⚠️ Please fill in Name, Student ID, and Program.'}), 400
    if any(s['id'] == student_id for s in students):
        return jsonify({'error': f'⚠️ Student ID "{student_id}" already exists.'}), 400

    # Sanitize grades: anything above 3.00 becomes 5
    for subj in student_subjects:
        try:
            g = float(subj.get('grade', ''))
            if g > 3.00:
                subj['grade'] = '5'
        except (ValueError, TypeError):
            subj['grade'] = 'N/A'

    students.append({'name': name, 'id': student_id, 'program': program, 'subjects': student_subjects})
    save_data(students, subjects)
    return jsonify({'message': f'✅ Student "{name}" saved successfully!'}), 201


@app.route('/api/students/<int:index>', methods=['PUT'])
def update_student(index):
    """
    Update an existing student by index.
    Python equivalent of JS updateStudent().
    """
    students, subjects = load_data()
    if index < 0 or index >= len(students):
        return jsonify({'error': 'Student not found.'}), 404

    body = request.get_json()
    name = (body.get('name') or '').strip()
    student_id = (body.get('id') or '').strip()
    program = (body.get('program') or '').strip()
    student_subjects = body.get('subjects', [])

    if not name or not student_id or not program:
        return jsonify({'error': 'Please fill all required fields.'}), 400
    if any(s['id'] == student_id and i != index for i, s in enumerate(students)):
        return jsonify({'error': f'Student ID "{student_id}" already used.'}), 400

    for subj in student_subjects:
        try:
            g = float(subj.get('grade', ''))
            if g > 3.00:
                subj['grade'] = '5'
        except (ValueError, TypeError):
            subj['grade'] = 'N/A'

    students[index] = {'name': name, 'id': student_id, 'program': program, 'subjects': student_subjects}
    save_data(students, subjects)
    return jsonify({'message': 'Student updated successfully.'})


@app.route('/api/students/<int:index>', methods=['DELETE'])
def delete_student(index):
    """
    Delete a student by index.
    Python equivalent of JS deleteStudent().
    """
    students, subjects = load_data()
    if index < 0 or index >= len(students):
        return jsonify({'error': 'Student not found.'}), 404
    removed = students.pop(index)
    save_data(students, subjects)
    return jsonify({'message': f'Student "{removed["name"]}" deleted.'})


@app.route('/api/subjects', methods=['POST'])
def add_subject():
    """
    Add a new professor subject.
    Python equivalent of JS addProfSubject().
    """
    students, subjects = load_data()
    body = request.get_json()
    name = (body.get('name') or '').strip()
    if not name:
        return jsonify({'error': 'Subject name is required.'}), 400
    if name.lower() in [s.lower() for s in subjects]:
        return jsonify({'error': f'⚠️ "{name}" already exists.'}), 400
    subjects.append(name)
    save_data(students, subjects)
    return jsonify({'message': f'✅ Course "{name}" added.'}), 201


@app.route('/api/subjects/<int:index>', methods=['DELETE'])
def delete_subject(index):
    """
    Remove a professor subject by index.
    Python equivalent of JS removeProfSubject().
    """
    students, subjects = load_data()
    if index < 0 or index >= len(subjects):
        return jsonify({'error': 'Subject not found.'}), 404
    removed = subjects.pop(index)
    save_data(students, subjects)
    return jsonify({'message': f'Course "{removed}" removed.'})


@app.route('/api/import', methods=['POST'])
def import_data():
    """
    Import student records and subjects from a JSON backup.
    Python equivalent of JS importData().
    """
    body = request.get_json()
    students = body.get('students', [])
    subjects = body.get('subjects', [])
    if not isinstance(students, list) or not isinstance(subjects, list):
        return jsonify({'error': '⚠️ Invalid JSON format.'}), 400
    save_data(students, subjects)
    return jsonify({'message': '✅ Data imported successfully!'})


@app.route('/api/export', methods=['GET'])
def export_data():
    """Export all data as a JSON response for download."""
    students, subjects = load_data()
    return jsonify({'students': students, 'subjects': subjects})


# ─── INIT ─────────────────────────────────────────────────────────

if __name__ == '__main__':
    # Ensure data file exists on first run
    if not os.path.exists(DATA_FILE):
        save_data([], [])
    # Auto-open browser after a short delay so Flask is ready
    threading.Timer(1.0, lambda: webbrowser.open('http://127.0.0.1:5000')).start()
    app.run(debug=True, port=5000, use_reloader=False)
