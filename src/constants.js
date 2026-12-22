export const MODES = [
  {
    id: 'generate',
    shortLabel: 'Generate',
    label: 'Generate Code',
    subtitle: 'New code',
    placeholder: 'e.g., simple sum of two no. in python',
    examples: [
      'simple sum of two no. in python',
      'REST API endpoint in Node.js Express for todo list',
      'Responsive login form with HTML and CSS',
    ],
  },
  {
    id: 'fix',
    shortLabel: 'Fix Code',
    label: 'Fix Code',
    subtitle: 'Fix errors',
    placeholder: 'Paste your broken code here (or upload a file below)...',
    examples: [
      'def add(a, b)\n    return a + b\nprint(add(5))',
      'const items = [1, 2, 3];\nfor (let i = 0; i <= items.length; i++) {\n  console.log(items[i].toFixed(2));\n}',
    ],
  },
  {
    id: 'explain',
    shortLabel: 'Explain',
    label: 'Explain Code',
    subtitle: 'Learn code',
    placeholder: 'Paste any code snippet to get a beginner-friendly line-by-line explanation...',
    examples: [
      'nums = [1, 2, 3, 4, 5]\nsquares = [n * n for n in nums if n % 2 == 0]\nprint(squares)',
      'function debounce(fn, delay) {\n  let timer;\n  return (...args) => {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), delay);\n  };\n}',
    ],
  },
];

export const LANGUAGES = [
  'Auto',
  'Python',
  'JavaScript',
  'TypeScript',
  'Java',
  'C',
  'C++',
  'C#',
  'PHP',
  'HTML',
  'CSS',
  'SQL',
  'Kotlin',
  'Swift',
  'Go',
  'Rust',
  'Ruby',
  'Dart',
];

export const RESPONSE_LANGUAGES = ['Auto', 'English', 'Hindi', 'Hinglish'];

export const EXTENSION_MAP = {
  Python: 'py',
  JavaScript: 'js',
  TypeScript: 'ts',
  Java: 'java',
  C: 'c',
  'C++': 'cpp',
  'C#': 'cs',
  PHP: 'php',
  HTML: 'html',
  CSS: 'css',
  SQL: 'sql',
  Kotlin: 'kt',
  Swift: 'swift',
  Go: 'go',
  Rust: 'rs',
  Ruby: 'rb',
  Dart: 'dart',
};

export function getExtensionForLanguage(language) {
  return EXTENSION_MAP[language] || 'txt';
}
