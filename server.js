const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;

// ========================
// DATA DIRECTORY & FILES SETUP
// ========================

const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

// Define all required JSON files with their default structures
const DATA_FILES = {
    'tasks.json': [],
    'goals.json': [],
    'memories.json': [],
    'appreciation.json': [],
    'activity.json': []
};

/**
 * Ensures that required directories and JSON files exist.
 * If they don't exist, they are created with default empty structures.
 */
function initializeDataStore() {
    // Create directories
    [DATA_DIR, UPLOADS_DIR].forEach(dir => {
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
            console.log(`✅ Created directory: ${dir}`);
        }
    });

    // Create JSON files with default content if they don't exist
    Object.entries(DATA_FILES).forEach(([filename, defaultContent]) => {
        const filePath = path.join(DATA_DIR, filename);
        if (!fs.existsSync(filePath)) {
            fs.writeFileSync(filePath, JSON.stringify(defaultContent, null, 2));
            console.log(`✅ Created file: ${filename}`);
        }
    });
}

// Initialize data store on startup
initializeDataStore();

// ========================
// MIDDLEWARE
// ========================

// Parse JSON bodies
app.use(express.json());
// Parse URL-encoded bodies
app.use(express.urlencoded({ extended: true }));
// Serve static files from the root directory (for HTML, CSS, JS)
app.use(express.static(__dirname));
// Serve uploaded images
app.use('/uploads', express.static(UPLOADS_DIR));

// ========================
// FILE UPLOAD CONFIGURATION
// ========================

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}${path.extname(file.originalname)}`;
        cb(null, uniqueName);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif|webp/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) {
            return cb(null, true);
        }
        cb(new Error('Only image files (jpeg, jpg, png, gif, webp) are allowed'));
    }
});

// ========================
// HELPER FUNCTIONS
// ========================

/**
 * Reads data from a JSON file.
 * @param {string} filename - The name of the file (e.g., 'tasks.json')
 * @returns {Array} Parsed JSON data
 */
function readData(filename) {
    try {
        const filePath = path.join(DATA_DIR, filename);
        const data = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        console.error(`Error reading ${filename}:`, error);
        return [];
    }
}

/**
 * Writes data to a JSON file.
 * @param {string} filename - The name of the file (e.g., 'tasks.json')
 * @param {Array} data - The data to write
 */
function writeData(filename, data) {
    try {
        const filePath = path.join(DATA_DIR, filename);
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    } catch (error) {
        console.error(`Error writing ${filename}:`, error);
        throw new Error(`Failed to write ${filename}`);
    }
}

/**
 * Adds an entry to the activity feed.
 * @param {string} action - Description of the action
 */
function addActivity(action) {
    const activities = readData('activity.json');
    activities.unshift({
        id: uuidv4(),
        action,
        timestamp: new Date().toISOString()
    });
    // Keep only the last 100 activities
    if (activities.length > 100) {
        activities.length = 100;
    }
    writeData('activity.json', activities);
}

// ========================
// API ROUTES
// ========================

// ------------------------
// TASKS
// ------------------------

/**
 * GET /api/tasks
 * Returns all tasks.
 */
app.get('/api/tasks', (req, res) => {
    try {
        const tasks = readData('tasks.json');
        res.json(tasks);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch tasks' });
    }
});

/**
 * POST /api/tasks
 * Creates a new task.
 */
app.post('/api/tasks', (req, res) => {
    try {
        const { title, description, assignedTo, priority, dueDate } = req.body;
        
        if (!title || !assignedTo || !priority) {
            return res.status(400).json({ error: 'Title, assignedTo, and priority are required' });
        }

        const tasks = readData('tasks.json');
        const newTask = {
            id: uuidv4(),
            title: title.trim(),
            description: description || '',
            assignedTo,
            priority,
            dueDate: dueDate || '',
            completed: false,
            createdAt: new Date().toISOString()
        };
        
        tasks.push(newTask);
        writeData('tasks.json', tasks);
        
        addActivity(`Created task: "${newTask.title}" assigned to ${newTask.assignedTo}`);
        res.status(201).json(newTask);
    } catch (error) {
        res.status(500).json({ error: 'Failed to create task' });
    }
});

/**
 * PUT /api/tasks/:id
 * Updates a task.
 */
app.put('/api/tasks/:id', (req, res) => {
    try {
        const { id } = req.params;
        const { title, description, assignedTo, priority, dueDate, completed } = req.body;
        
        const tasks = readData('tasks.json');
        const taskIndex = tasks.findIndex(t => t.id === id);
        
        if (taskIndex === -1) {
            return res.status(404).json({ error: 'Task not found' });
        }

        const updatedTask = {
            ...tasks[taskIndex],
            title: title !== undefined ? title.trim() : tasks[taskIndex].title,
            description: description !== undefined ? description : tasks[taskIndex].description,
            assignedTo: assignedTo !== undefined ? assignedTo : tasks[taskIndex].assignedTo,
            priority: priority !== undefined ? priority : tasks[taskIndex].priority,
            dueDate: dueDate !== undefined ? dueDate : tasks[taskIndex].dueDate,
            completed: completed !== undefined ? completed : tasks[taskIndex].completed
        };

        tasks[taskIndex] = updatedTask;
        writeData('tasks.json', tasks);
        
        addActivity(`Updated task: "${updatedTask.title}"`);
        res.json(updatedTask);
    } catch (error) {
        res.status(500).json({ error: 'Failed to update task' });
    }
});

/**
 * DELETE /api/tasks/:id
 * Deletes a task.
 */
app.delete('/api/tasks/:id', (req, res) => {
    try {
        const { id } = req.params;
        const tasks = readData('tasks.json');
        const taskToDelete = tasks.find(t => t.id === id);
        
        if (!taskToDelete) {
            return res.status(404).json({ error: 'Task not found' });
        }

        const filteredTasks = tasks.filter(t => t.id !== id);
        writeData('tasks.json', filteredTasks);
        
        addActivity(`Deleted task: "${taskToDelete.title}"`);
        res.json({ message: 'Task deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete task' });
    }
});

// ------------------------
// GOALS
// ------------------------

/**
 * GET /api/goals
 * Returns all goals.
 */
app.get('/api/goals', (req, res) => {
    try {
        const goals = readData('goals.json');
        res.json(goals);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch goals' });
    }
});

/**
 * POST /api/goals
 * Creates a new goal.
 */
app.post('/api/goals', (req, res) => {
    try {
        const { title, progress } = req.body;
        
        if (!title) {
            return res.status(400).json({ error: 'Title is required' });
        }

        const goals = readData('goals.json');
        const newGoal = {
            id: uuidv4(),
            title: title.trim(),
            progress: Math.min(100, Math.max(0, parseInt(progress) || 0)),
            createdAt: new Date().toISOString()
        };
        
        goals.push(newGoal);
        writeData('goals.json', goals);
        
        addActivity(`Created goal: "${newGoal.title}"`);
        res.status(201).json(newGoal);
    } catch (error) {
        res.status(500).json({ error: 'Failed to create goal' });
    }
});

/**
 * PUT /api/goals/:id
 * Updates a goal.
 */
app.put('/api/goals/:id', (req, res) => {
    try {
        const { id } = req.params;
        const { title, progress } = req.body;
        
        const goals = readData('goals.json');
        const goalIndex = goals.findIndex(g => g.id === id);
        
        if (goalIndex === -1) {
            return res.status(404).json({ error: 'Goal not found' });
        }

        const updatedGoal = {
            ...goals[goalIndex],
            title: title !== undefined ? title.trim() : goals[goalIndex].title,
            progress: progress !== undefined ? Math.min(100, Math.max(0, parseInt(progress) || 0)) : goals[goalIndex].progress
        };

        goals[goalIndex] = updatedGoal;
        writeData('goals.json', goals);
        
        addActivity(`Updated goal: "${updatedGoal.title}"`);
        res.json(updatedGoal);
    } catch (error) {
        res.status(500).json({ error: 'Failed to update goal' });
    }
});

/**
 * DELETE /api/goals/:id
 * Deletes a goal.
 */
app.delete('/api/goals/:id', (req, res) => {
    try {
        const { id } = req.params;
        const goals = readData('goals.json');
        const goalToDelete = goals.find(g => g.id === id);
        
        if (!goalToDelete) {
            return res.status(404).json({ error: 'Goal not found' });
        }

        const filteredGoals = goals.filter(g => g.id !== id);
        writeData('goals.json', filteredGoals);
        
        addActivity(`Deleted goal: "${goalToDelete.title}"`);
        res.json({ message: 'Goal deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete goal' });
    }
});

// ------------------------
// MEMORIES
// ------------------------

/**
 * GET /api/memories
 * Returns all memories.
 */
app.get('/api/memories', (req, res) => {
    try {
        const memories = readData('memories.json');
        res.json(memories);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch memories' });
    }
});

/**
 * POST /api/memories
 * Creates a new memory with image upload.
 */
app.post('/api/memories', upload.single('image'), (req, res) => {
    try {
        const { title, description } = req.body;
        
        if (!title) {
            return res.status(400).json({ error: 'Title is required' });
        }

        const memories = readData('memories.json');
        const newMemory = {
            id: uuidv4(),
            title: title.trim(),
            description: description || '',
            image: req.file ? `/uploads/${req.file.filename}` : '',
            createdAt: new Date().toISOString()
        };
        
        memories.push(newMemory);
        writeData('memories.json', memories);
        
        addActivity(`Added memory: "${newMemory.title}"`);
        res.status(201).json(newMemory);
    } catch (error) {
        res.status(500).json({ error: 'Failed to create memory' });
    }
});

/**
 * DELETE /api/memories/:id
 * Deletes a memory.
 */
app.delete('/api/memories/:id', (req, res) => {
    try {
        const { id } = req.params;
        const memories = readData('memories.json');
        const memoryToDelete = memories.find(m => m.id === id);
        
        if (!memoryToDelete) {
            return res.status(404).json({ error: 'Memory not found' });
        }

        // Delete the image file if it exists
        if (memoryToDelete.image) {
            const imagePath = path.join(__dirname, memoryToDelete.image);
            if (fs.existsSync(imagePath)) {
                fs.unlinkSync(imagePath);
            }
        }

        const filteredMemories = memories.filter(m => m.id !== id);
        writeData('memories.json', filteredMemories);
        
        addActivity(`Deleted memory: "${memoryToDelete.title}"`);
        res.json({ message: 'Memory deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete memory' });
    }
});

// ------------------------
// APPRECIATION
// ------------------------

/**
 * GET /api/appreciation
 * Returns all appreciation notes.
 */
app.get('/api/appreciation', (req, res) => {
    try {
        const appreciation = readData('appreciation.json');
        res.json(appreciation);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch appreciation notes' });
    }
});

/**
 * POST /api/appreciation
 * Creates a new appreciation note.
 */
app.post('/api/appreciation', (req, res) => {
    try {
        const { note, from } = req.body;
        
        if (!note) {
            return res.status(400).json({ error: 'Note is required' });
        }

        const appreciation = readData('appreciation.json');
        const newNote = {
            id: uuidv4(),
            note: note.trim(),
            from: from || 'Anonymous',
            hearts: 0,
            createdAt: new Date().toISOString()
        };
        
        appreciation.push(newNote);
        writeData('appreciation.json', appreciation);
        
        addActivity(`Sent appreciation note from ${newNote.from}`);
        res.status(201).json(newNote);
    } catch (error) {
        res.status(500).json({ error: 'Failed to create appreciation note' });
    }
});

/**
 * POST /api/appreciation/:id/heart
 * Adds a heart reaction to an appreciation note.
 */
app.post('/api/appreciation/:id/heart', (req, res) => {
    try {
        const { id } = req.params;
        const appreciation = readData('appreciation.json');
        const noteIndex = appreciation.findIndex(n => n.id === id);
        
        if (noteIndex === -1) {
            return res.status(404).json({ error: 'Appreciation note not found' });
        }

        appreciation[noteIndex].hearts += 1;
        writeData('appreciation.json', appreciation);
        
        res.json(appreciation[noteIndex]);
    } catch (error) {
        res.status(500).json({ error: 'Failed to add heart' });
    }
});

/**
 * DELETE /api/appreciation/:id
 * Deletes an appreciation note.
 */
app.delete('/api/appreciation/:id', (req, res) => {
    try {
        const { id } = req.params;
        const appreciation = readData('appreciation.json');
        const filteredNotes = appreciation.filter(n => n.id !== id);
        
        if (filteredNotes.length === appreciation.length) {
            return res.status(404).json({ error: 'Appreciation note not found' });
        }

        writeData('appreciation.json', filteredNotes);
        addActivity('Deleted an appreciation note');
        res.json({ message: 'Appreciation note deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete appreciation note' });
    }
});

// ------------------------
// ACTIVITY
// ------------------------

/**
 * GET /api/activity
 * Returns all activities.
 */
app.get('/api/activity', (req, res) => {
    try {
        const activities = readData('activity.json');
        res.json(activities);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch activities' });
    }
});

// ========================
// SERVE FRONTEND
// ========================

/**
 * Serves the main HTML page.
 */
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// ========================
// ERROR HANDLING
// ========================

// Global error handler for multer
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        return res.status(400).json({ error: err.message });
    }
    if (err.message && err.message.includes('Only image files')) {
        return res.status(400).json({ error: err.message });
    }
    next(err);
});

// Generic error handler
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'An unexpected error occurred' });
});

// ========================
// START SERVER
// ========================

app.listen(PORT, () => {
    console.log(`🚀 Chris & Mahi Wall is running on http://localhost:${PORT}`);
    console.log(`📁 Data directory: ${DATA_DIR}`);
    console.log(`📁 Uploads directory: ${UPLOADS_DIR}`);
});

module.exports = app; // For testing