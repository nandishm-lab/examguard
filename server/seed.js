const dotenv = require('dotenv');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const Exam = require('./models/Exam');
const Submission = require('./models/Submission');
const ViolationLog = require('./models/ViolationLog');
const User = require('./models/User');

dotenv.config();

const questions = [
  {
    type: 'mcq',
    questionText: 'Which data structure follows the LIFO (Last In, First Out) principle?',
    options: ['Queue', 'Stack', 'Linked List', 'Binary Tree'],
    correctOptionIndex: 1,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which data structure follows the FIFO (First In, First Out) principle?',
    options: ['Stack', 'Tree', 'Queue', 'Graph'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'What is the time complexity of Binary Search in the worst case?',
    options: ['O(1)', 'O(n)', 'O(log n)', 'O(n^2)'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which keyword is used to define a function in Python?',
    options: ['func', 'define', 'def', 'function'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'In Python, which built-in function returns the number of items in a list?',
    options: ['count()', 'size()', 'length()', 'len()'],
    correctOptionIndex: 3,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which SQL command is used to retrieve data from a database table?',
    options: ['GET', 'SELECT', 'FETCH', 'EXTRACT'],
    correctOptionIndex: 1,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'In DBMS, what does ACID stand for?',
    options: [
      'Atomicity, Consistency, Isolation, Durability',
      'Accuracy, Clarity, Integrity, Data',
      'Access, Control, Indexing, Durability',
      'Atomicity, Concurrency, Isolation, Database',
    ],
    correctOptionIndex: 0,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which SQL key uniquely identifies each record in a table?',
    options: ['Foreign Key', 'Primary Key', 'Composite Key', 'Alternate Key'],
    correctOptionIndex: 1,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which HTTP status code means "Not Found"?',
    options: ['200', '401', '403', '404'],
    correctOptionIndex: 3,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which HTTP status code indicates a user is authenticated but lacks permission?',
    options: ['400 Bad Request', '401 Unauthorized', '403 Forbidden', '500 Internal Server Error'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'What does HTML stand for?',
    options: [
      'Hyper Text Markup Language',
      'High Tech Modern Language',
      'Hyper Transfer Machine Language',
      'Home Tool Markup Language',
    ],
    correctOptionIndex: 0,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which CSS property is used to change the text color of an element?',
    options: ['font-color', 'text-color', 'color', 'foreground'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'In JavaScript, which keyword declares a variable whose reference cannot be reassigned?',
    options: ['var', 'let', 'const', 'static'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'In React, which hook is used to manage state inside a functional component?',
    options: ['useEffect', 'useState', 'useRef', 'useMemo'],
    correctOptionIndex: 1,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'MongoDB stores data records as which type of structure?',
    options: ['SQL Tables', 'BSON / JSON-like Documents', 'XML Spreadsheets', 'Flat CSV Rows'],
    correctOptionIndex: 1,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which Express.js method is used to handle HTTP POST requests?',
    options: ['app.send()', 'app.post()', 'app.push()', 'app.create()'],
    correctOptionIndex: 1,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which of the following is NOT an Object-Oriented Programming (OOP) pillar?',
    options: ['Encapsulation', 'Inheritance', 'Polymorphism', 'Compilation'],
    correctOptionIndex: 3,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'In Java, where are objects allocated in memory?',
    options: ['Stack', 'Heap', 'CPU Register', 'Cache'],
    correctOptionIndex: 1,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'In C programming, which symbol is used to get the memory address of a variable?',
    options: ['*', '&', '#', '@'],
    correctOptionIndex: 1,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which Operating System component switches the CPU from one process to another?',
    options: ['Compiler', 'Linker', 'Scheduler', 'Assembler'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which layer of the OSI model is responsible for routing packets between networks?',
    options: ['Physical Layer', 'Data Link Layer', 'Network Layer', 'Session Layer'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which protocol is used for secure encrypted communication over the web?',
    options: ['HTTP', 'FTP', 'HTTPS', 'Telnet'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'In cybersecurity, what does the "CIA" triad stand for?',
    options: [
      'Confidentiality, Integrity, Availability',
      'Control, Identity, Access',
      'Cyber, Internet, Authentication',
      'Cryptography, Inspection, Auditing',
    ],
    correctOptionIndex: 0,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'Which Git command is used to upload local commits to a remote repository?',
    options: ['git pull', 'git commit', 'git push', 'git clone'],
    correctOptionIndex: 2,
    marks: 1,
  },
  {
    type: 'mcq',
    questionText: 'What is the binary representation of the decimal number 10?',
    options: ['1001', '1010', '1100', '1011'],
    correctOptionIndex: 1,
    marks: 1,
  },
];

const seed = async () => {
  await connectDB();

  const admin = await User.findOne({ role: 'admin' });
  if (!admin) {
    console.error('No admin user found. Register an admin account first.');
    process.exit(1);
  }

  // Clear old exam, submissions, and violation logs for a clean 25-question reset
  await ViolationLog.deleteMany({});
  await Submission.deleteMany({});
  await Exam.deleteMany({});

  const exam = await Exam.create({
    title: 'MCA Programming & Computer Science Assessment',
    description: '25 multiple-choice questions covering programming, DSA, DBMS, OS, networking, and web fundamentals.',
    durationMinutes: 25,
    maxViolations: 5,
    isActive: true,
    instructions: [
      'This exam contains 25 randomized multiple-choice questions (1 mark each).',
      'Keep your face clearly visible in the webcam throughout the exam.',
      'Do not switch tabs, exit fullscreen, or use copy/paste shortcuts.',
      'Reaching 5 security violations will automatically submit your exam.',
    ],
    questions,
    createdBy: admin._id,
  });

  console.log(`✅ Seeded "${exam.title}" with ${exam.questions.length} MCQs.`);
  await mongoose.connection.close();
  process.exit(0);
};

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});