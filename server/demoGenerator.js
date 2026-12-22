export function detectLanguageFromPrompt(prompt, requestedLanguage) {
  if (requestedLanguage && requestedLanguage !== 'Auto') return requestedLanguage;
  const p = (prompt || '').toLowerCase();
  if (p.includes('python') || p.includes('def ') || p.includes('print(')) return 'Python';
  if (p.includes('typescript') || p.includes('interface ')) return 'TypeScript';
  if (p.includes('javascript') || p.includes('node') || p.includes('console.log')) return 'JavaScript';
  if (p.includes('java') || p.includes('system.out')) return 'Java';
  if (p.includes('c++') || p.includes('cpp') || p.includes('#include <iostream>')) return 'C++';
  if (p.includes('c#') || p.includes('csharp')) return 'C#';
  if (p.includes('php') || p.includes('<?php')) return 'PHP';
  if (p.includes('html')) return 'HTML';
  if (p.includes('css')) return 'CSS';
  if (p.includes('sql') || p.includes('select ')) return 'SQL';
  if (p.includes('kotlin')) return 'Kotlin';
  if (p.includes('swift')) return 'Swift';
  if (p.includes('rust') || p.includes('fn main')) return 'Rust';
  if (p.includes('golang') || p.includes('package main')) return 'Go';
  if (p.includes('ruby')) return 'Ruby';
  if (p.includes('dart') || p.includes('flutter')) return 'Dart';
  return 'Python';
}

function isHinglish(text) {
  return /\b(hai|ka|ki|ke|do|no|karo|banao|mera|mujhe|kaise|liye|aur|nahi|ya|kya|chahiye)\b/i.test(
    text || ''
  );
}

export function buildDemoResponse({ mode, userPrompt, errorMessage, language, responseLanguage }) {
  const detectedLang = detectLanguageFromPrompt(userPrompt, language);
  const useHinglish =
    responseLanguage === 'Hinglish' || (responseLanguage === 'Auto' && isHinglish(userPrompt));
  const useHindi = responseLanguage === 'Hindi';

  if (mode === 'generate') {
    const isSum = /sum|add|plus|jod/i.test(userPrompt);
    const code =
      isSum && detectedLang === 'Python'
        ? `def add_numbers(a: float, b: float) -> float:
    """Return the sum of two numbers."""
    return a + b


def main():
    try:
        num1 = float(input("Enter first number: "))
        num2 = float(input("Enter second number: "))
        result = add_numbers(num1, num2)
        print(f"Sum of {num1} and {num2} is: {result}")
    except ValueError:
        print("Error: Please enter valid numeric values.")


if __name__ == "__main__":
    main()`
        : detectedLang === 'JavaScript'
        ? `function solveTask(input) {
  if (!input) {
    throw new Error('Input is required.');
  }
  return \`Processed: \${input}\`;
}

try {
  const output = solveTask(${JSON.stringify(userPrompt.slice(0, 60))});
  console.log(output);
} catch (error) {
  console.error('Error:', error.message);
}`
        : `def main():
    print("Demo mode template generated for your prompt:")
    print(${JSON.stringify(userPrompt.slice(0, 120))})
    print("Add your OpenAI, Gemini, or Claude API key in the Admin Panel for live AI code generation.")


if __name__ == "__main__":
    main()`;

    return {
      programmingLanguage: detectedLang,
      understanding: useHindi
        ? `आपने "${userPrompt}" के लिए ${detectedLang} कोड जनरेट करने का अनुरोध किया है। (Demo Mode — Live AI के लिए Admin Panel में API key जोड़ें।)`
        : useHinglish
        ? `Aapne "${userPrompt}" ke liye ${detectedLang} code generate karne ko kaha hai. (Demo Mode active hai — real AI output ke liye Admin Panel mein OpenAI / Gemini / Claude API key add karein.)`
        : `You asked to generate ${detectedLang} code for: "${userPrompt}". (Running in Demo Mode — add an OpenAI, Gemini, or Claude API key in the Admin Panel for live AI generation.)`,
      code,
      explanation: useHinglish
        ? isSum
          ? 'Is program mein add_numbers(a, b) function do numbers ka sum return karta hai. main() user se input leta hai, invalid number ke liye try/except error handling karta hai, aur clean formatted result print karta hai.'
          : 'Ye ek clean demo template hai. Jab aap Admin Panel mein apni API keys configure karenge, to OpenAI code generate karega, Gemini review karega, aur Claude optimize karke detail explanation dega.'
        : isSum
        ? 'The `add_numbers(a, b)` helper cleanly computes the sum of two numbers. `main()` reads user input, converts both values to floats with `try/except ValueError` error handling, and prints the formatted result.'
        : 'This is a structured demo response because no live LLM API keys are currently configured. Once you add keys in the Admin Panel, the 3-LLM pipeline will generate tailored, reviewed, and optimized code.',
      dependencies: 'None (standard library only)',
      howToRun:
        detectedLang === 'JavaScript'
          ? '1. Save the code as `main.js`\n2. Run: `node main.js`\n(Note: Demo output was NOT automatically executed or tested.)'
          : '1. Save the code as `main.py`\n2. Run: `python main.py`\n(Note: Demo output was NOT automatically executed or tested.)',
    };
  }

  if (mode === 'fix') {
    const cleaned = (userPrompt || '').trim();
    return {
      programmingLanguage: detectedLang,
      errorAnalysis: useHinglish
        ? `Demo Mode mein aapka ${detectedLang} code aur error message (${errorMessage || 'not provided'}) receive ho gaya hai. Live bug detection ke liye Admin Panel mein API key add karein.`
        : `Received your ${detectedLang} snippet and error message (${errorMessage || 'none provided'}) in Demo Mode. Configure at least one live LLM provider in the Admin Panel for real static debugging.`,
      identifiedProblems:
        '- Demo Mode cannot perform live semantic/runtime bug analysis.\n- Review missing colons, unclosed brackets, undefined variables, and indentation.\n- Check the exact line number referenced in your error message.',
      code:
        cleaned ||
        `# Paste your ${detectedLang} code above and add an API key in Admin Panel to get a live fix.`,
      changesMade:
        '- Preserved original code safely (no automated mutations performed in Demo Mode).\n- Connect OpenAI, Gemini, or Claude in Admin Panel to run real Fix Code analysis.',
      howToRun:
        detectedLang === 'JavaScript'
          ? '1. Save as `fixed.js`\n2. Run: `node fixed.js`\n(Note: Code has NOT been automatically executed or tested.)'
          : '1. Save as `fixed.py`\n2. Run: `python fixed.py`\n(Note: Code has NOT been automatically executed or tested.)',
    };
  }

  return {
    programmingLanguage: detectedLang,
    codeOverview: useHinglish
      ? `Ye ${detectedLang} code Demo Mode mein analyze hua hai. Real line-by-line AI explanation ke liye Admin Panel mein OpenAI, Gemini, ya Claude API key add karein.`
      : `This ${detectedLang} snippet was received in Demo Mode. Add an OpenAI, Gemini, or Claude API key in the Admin Panel for detailed AI-powered line-by-line explanations.`,
    lineByLine: (userPrompt || '')
      .split('\n')
      .slice(0, 12)
      .map((line, i) => `Line ${i + 1}: \`${line || ' '}\` — Reviewed structurally (enable a live API key for semantic explanation).`)
      .join('\n'),
    workingLogic:
      'In live mode, Stage 1 parses the snippet, Stage 2 verifies accuracy and edge cases, and Stage 3 rewrites the explanation in simple beginner-friendly language.',
    example:
      'Try configuring GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY in `.env` or the Admin Panel, then click Regenerate Code.',
    expectedOutput:
      'Expected output will be predicted once a live LLM provider is configured. (Note: Predicted output is not executed.)',
    code: (userPrompt || '').trim(),
  };
}
