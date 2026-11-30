import {
  Challenge,
  ForRangeVisualisation,
  LoopVisualisation,
  RobotDirection,
  RobotGridConfig,
  ValidationResult,
  WhileLoopVisualisation,
} from '../types/game';

/**
 * Normalises a line of Python code for equivalence checking:
 * - Converts single-quoted strings to double-quoted strings where valid
 * - Normalises spacing around operators and commas (preserving leading indentation)
 */
export function normalisePythonLine(line: string): string {
  const leadingSpacesMatch = line.match(/^( *)/);
  const indent = leadingSpacesMatch ? leadingSpacesMatch[1] : '';
  let trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return '';

  // Convert valid 'single quoted' strings to "double quoted" strings
  trimmed = trimmed.replace(/'([^'\\]*)'/g, '"$1"');

  // Normalise whitespace outside string literals
  const parts: string[] = [];
  let inString = false;
  let current = '';

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '"') {
      if (inString) {
        current += ch;
        parts.push(current);
        current = '';
        inString = false;
      } else {
        if (current) parts.push(current);
        current = '"';
        inString = true;
      }
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);

  const normalisedParts = parts.map((part) => {
    if (part.startsWith('"') && part.endsWith('"')) {
      return part;
    }
    return part
      .replace(/\s*(==|!=|>=|<=|\+=|-=)\s*/g, ' $1 ')
      .replace(/\s*(?<![=!<>+-])([=+\-*/<>])(?!=)\s*/g, ' $1 ')
      // Fix negative numbers like (3, 0, - 1) -> (3, 0, -1)
      .replace(/([,(])\s*-\s*(\d+)/g, '$1 -$2')
      .replace(/\s*,\s*/g, ', ')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')')
      .replace(/\s+:/g, ':')
      .replace(/\s+/g, ' ');
  });

  return indent + normalisedParts.join('').trim();
}

export function normalisePythonProgram(code: string): string {
  return code
    .split(/\r?\n/)
    .map(normalisePythonLine)
    .filter((line) => line.length > 0)
    .join('\n');
}

interface SimValue {
  type: 'int' | 'float' | 'str' | 'bool';
  value: number | string | boolean;
}

interface SimulatorOutput {
  ok: boolean;
  outputLines: string[];
  errorType?: string;
  errorMessage?: string;
  errorPattern?: string;
  loopVisualisation?: LoopVisualisation;
  robotPath?: Array<{
    x: number;
    y: number;
    dir: RobotDirection;
    status: 'moving' | 'obstacle' | 'out_of_bounds' | 'goal';
  }>;
}

/**
 * Safe, deterministic Python 3 subset simulator (No eval() or Function() used).
 * Supports Gateway Level 2 Computer Programming concepts:
 * print(), input(), int(), float(), str(), round(), .lower(), variables,
 * strings, integers, floats, Booleans (True, False),
 * arithmetic (+, -, *, /), augmented assignment (+=, -=),
 * comparisons (==, !=, >=, <=, >, <), logical (and, or),
 * if/elif/else, for ... in range(...), while ..., break,
 * random.randint(a, b), and Robot Programmer commands.
 */
export function simulatePythonProgram(
  code: string,
  simulatedInputs: string[] = [],
  robotConfig?: RobotGridConfig,
  simulatedRandomValues: number[] = []
): SimulatorOutput {
  const rawLines = code.split(/\r?\n/);
  const outputLines: string[] = [];
  const env: Record<string, SimValue> = {};
  let inputCursor = 0;
  let randomCursor = 0;
  let capturedLoopVis: LoopVisualisation | undefined;

  // Check common syntax mistakes line by line first
  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Check placeholders still left in code
    if (trimmed.includes('____')) {
      return {
        ok: false,
        outputLines,
        errorType: 'SyntaxError',
        errorMessage: `Line ${i + 1}: Replace the ____ blank with valid Python code.`,
        errorPattern: 'unfilled_blank',
      };
    }

    // Check capital Print / If / For / While
    if (/^(Print|PRINT)\s*\(/.test(trimmed)) {
      return {
        ok: false,
        outputLines,
        errorType: 'NameError',
        errorMessage: `Line ${i + 1}: NameError: name 'Print' is not defined. Did you mean lowercase 'print'?`,
        errorPattern: 'uppercase_print',
      };
    }
    if (/^(If|For|While|Elif|Else)\b/.test(trimmed)) {
      return {
        ok: false,
        outputLines,
        errorType: 'SyntaxError',
        errorMessage: `Line ${i + 1}: SyntaxError: Python keywords like if, for and while must be all lowercase.`,
        errorPattern: 'uppercase_keyword',
      };
    }

    // Check unclosed quotes
    const doubleQuotes = (trimmed.match(/"/g) || []).length;
    const singleQuotes = (trimmed.match(/'/g) || []).length;
    if (doubleQuotes % 2 !== 0 || singleQuotes % 2 !== 0) {
      return {
        ok: false,
        outputLines,
        errorType: 'SyntaxError',
        errorMessage: `Line ${i + 1}: SyntaxError: unterminated string literal (check your quotation marks).`,
        errorPattern: 'missing_quote',
      };
    }

    // Check mismatched parentheses
    let depth = 0;
    let inQuote: string | null = null;
    for (const ch of trimmed) {
      if ((ch === '"' || ch === "'") && !inQuote) inQuote = ch;
      else if (ch === inQuote) inQuote = null;
      else if (!inQuote) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
      }
    }
    if (depth !== 0) {
      return {
        ok: false,
        outputLines,
        errorType: 'SyntaxError',
        errorMessage: `Line ${i + 1}: SyntaxError: unmatched brackets ( ). Check your opening and closing brackets.`,
        errorPattern: 'missing_parens',
      };
    }

    // Check 'else if' instead of 'elif'
    if (/^else\s+if\b/.test(trimmed)) {
      return {
        ok: false,
        outputLines,
        errorType: 'SyntaxError',
        errorMessage: `Line ${i + 1}: SyntaxError: invalid syntax. In Python, use 'elif' instead of 'else if'.`,
        errorPattern: 'used_else_if',
      };
    }

    // Check block headers (if, elif, else, for, while) for missing colons or single =
    if (/^(if|elif|else|for|while)\b/.test(trimmed)) {
      if (!trimmed.endsWith(':')) {
        return {
          ok: false,
          outputLines,
          errorType: 'SyntaxError',
          errorMessage: `Line ${i + 1}: SyntaxError: expected ':' at the end of the ${trimmed.split(/\s+/)[0]} statement.`,
          errorPattern: 'missing_colon',
        };
      }
      if (/^(if|elif|while)\b/.test(trimmed)) {
        const condPart = trimmed.replace(/^(if|elif|while)\s+/, '').slice(0, -1);
        if (condPart.includes('=>') || condPart.includes('=<')) {
          return {
            ok: false,
            outputLines,
            errorType: 'SyntaxError',
            errorMessage: `Line ${i + 1}: SyntaxError: write '>=' or '<=' with the equals sign second.`,
            errorPattern: 'reversed_operator',
          };
        }
        // Detect single = that isn't ==, !=, >=, <=
        if (/(?<![=!<>])=(?!=)/.test(condPart)) {
          return {
            ok: false,
            outputLines,
            errorType: 'SyntaxError',
            errorMessage: `Line ${i + 1}: SyntaxError: cannot assign inside a condition. Use '==' to compare values.`,
            errorPattern: 'single_equals_in_if',
          };
        }
        if (/\b(AND|OR)\b/.test(condPart)) {
          return {
            ok: false,
            outputLines,
            errorType: 'SyntaxError',
            errorMessage: `Line ${i + 1}: SyntaxError: logical operators must be lowercase ('and' / 'or').`,
            errorPattern: 'uppercase_and',
          };
        }
      }
    }
  }

  // Robot state if robotConfig is provided
  const robotState = robotConfig
    ? {
        x: robotConfig.start.x,
        y: robotConfig.start.y,
        dir: robotConfig.start.dir,
        path: [
          {
            x: robotConfig.start.x,
            y: robotConfig.start.y,
            dir: robotConfig.start.dir,
            status: 'moving' as 'moving' | 'obstacle' | 'out_of_bounds' | 'goal',
          },
        ],
        crashed: false,
        crashReason: '',
        crashPattern: '',
      }
    : undefined;

  const applyRobotMove = (dx: number, dy: number, dir: RobotDirection) => {
    if (!robotConfig || !robotState || robotState.crashed) return;
    const nx = robotState.x + dx;
    const ny = robotState.y + dy;
    robotState.dir = dir;

    if (nx < 0 || nx >= robotConfig.width || ny < 0 || ny >= robotConfig.height) {
      robotState.crashed = true;
      robotState.crashReason = 'Robo-Py moved outside the arena grid boundaries!';
      robotState.crashPattern = 'out_of_bounds';
      robotState.path.push({ x: robotState.x, y: robotState.y, dir, status: 'out_of_bounds' });
      return;
    }

    const hitObstacle = robotConfig.obstacles.some((obs) => obs.x === nx && obs.y === ny);
    if (hitObstacle) {
      robotState.x = nx;
      robotState.y = ny;
      robotState.crashed = true;
      robotState.crashReason = `Robo-Py hit a laser barrier at (${nx}, ${ny})!`;
      robotState.crashPattern = 'hit_obstacle';
      robotState.path.push({ x: nx, y: ny, dir, status: 'obstacle' });
      return;
    }

    robotState.x = nx;
    robotState.y = ny;
    const isGoal = nx === robotConfig.goal.x && ny === robotConfig.goal.y;
    robotState.path.push({
      x: nx,
      y: ny,
      dir,
      status: isGoal ? 'goal' : 'moving',
    });
  };

  const formatSimValue = (v: SimValue): string => {
    if (v.type === 'bool') {
      return v.value ? 'True' : 'False';
    }
    if (v.type === 'float') {
      // Round floating point representation noise like 12.000000000000002 -> 12.0
      const num = Number(Number(v.value).toPrecision(12));
      return Number.isInteger(num) ? `${num}.0` : String(num);
    }
    return String(v.value);
  };

  // Helper: evaluate a single atomic value or expression
  const evalExpr = (exprRaw: string, lineNum: number): SimValue => {
    let expr = exprRaw.trim();
    if (expr.startsWith('(') && expr.endsWith(')')) {
      let d = 0;
      let wrapsAll = true;
      for (let i = 0; i < expr.length - 1; i++) {
        if (expr[i] === '(') d++;
        if (expr[i] === ')') d--;
        if (d === 0) {
          wrapsAll = false;
          break;
        }
      }
      if (wrapsAll) expr = expr.slice(1, -1).trim();
    }

    // Boolean literals True / False
    if (expr === 'True') return { type: 'bool', value: true };
    if (expr === 'False') return { type: 'bool', value: false };
    if (expr === 'true' || expr === 'false') {
      throw {
        type: 'NameError',
        message: `Line ${lineNum}: NameError: name '${expr}' is not defined. In Python, Booleans start with a capital letter: True or False.`,
        pattern: 'lowercase_bool',
      };
    }

    // Handle .lower() suffix on string literal or variable
    if (expr.endsWith('.lower()')) {
      const baseExpr = expr.slice(0, -'.lower()'.length).trim();
      const baseVal = evalExpr(baseExpr, lineNum);
      if (baseVal.type !== 'str') {
        throw {
          type: 'TypeError',
          message: `Line ${lineNum}: .lower() can only be used on text strings.`,
        };
      }
      return { type: 'str', value: String(baseVal.value).toLowerCase() };
    }

    // Handle random.randint(a, b)
    const randMatch = expr.match(/^random\.randint\s*\((.+)\)$/);
    if (randMatch) {
      const args = randMatch[1].split(',').map((a) => evalExpr(a.trim(), lineNum));
      if (args.length !== 2 || args[0].type !== 'int' || args[1].type !== 'int') {
        throw {
          type: 'TypeError',
          message: `Line ${lineNum}: random.randint(a, b) requires two whole numbers (integers).`,
        };
      }
      const minVal = Number(args[0].value);
      const maxVal = Number(args[1].value);
      if (minVal > maxVal) {
        throw {
          type: 'ValueError',
          message: `Line ${lineNum}: ValueError: empty range in random.randint(${minVal}, ${maxVal}). Start must be <= stop.`,
        };
      }
      const nextRand =
        randomCursor < simulatedRandomValues.length
          ? simulatedRandomValues[randomCursor++]
          : Math.floor((minVal + maxVal) / 2);
      const clampedRand = Math.max(minVal, Math.min(maxVal, nextRand));
      return { type: 'int', value: clampedRand };
    }

    // Handle round(x, n) or round(x)
    const roundMatch = expr.match(/^round\s*\((.+)\)$/);
    if (roundMatch) {
      const parts = roundMatch[1].split(',').map((p) => evalExpr(p.trim(), lineNum));
      const numVal = Number(parts[0].value);
      if (parts.length === 1) {
        return { type: 'int', value: Math.round(numVal) };
      }
      const digits = Number(parts[1].value);
      const factor = Math.pow(10, digits);
      return { type: 'float', value: Math.round(numVal * factor) / factor };
    }

    // Handle str(...) conversion
    if (/^str\s*\((.+)\)$/.test(expr)) {
      const inner = expr.replace(/^str\s*\(/, '').slice(0, -1);
      const val = evalExpr(inner, lineNum);
      return { type: 'str', value: formatSimValue(val) };
    }

    // Handle int(...) conversion
    if (/^int\s*\((.+)\)$/.test(expr)) {
      const inner = expr.replace(/^int\s*\(/, '').slice(0, -1);
      const val = evalExpr(inner, lineNum);
      const parsed = parseInt(String(val.value).trim(), 10);
      if (Number.isNaN(parsed)) {
        throw {
          type: 'ValueError',
          message: `Line ${lineNum}: ValueError: invalid literal for int(): '${val.value}'`,
        };
      }
      return { type: 'int', value: parsed };
    }

    // Handle float(...) conversion
    if (/^float\s*\((.+)\)$/.test(expr)) {
      const inner = expr.replace(/^float\s*\(/, '').slice(0, -1);
      const val = evalExpr(inner, lineNum);
      const parsed = parseFloat(String(val.value).trim());
      if (Number.isNaN(parsed)) {
        throw {
          type: 'ValueError',
          message: `Line ${lineNum}: ValueError: could not convert string to float: '${val.value}'`,
        };
      }
      return { type: 'float', value: parsed };
    }

    // Handle input(...)
    if (/^input\s*\((.*)\)$/.test(expr)) {
      const nextInput =
        inputCursor < simulatedInputs.length ? simulatedInputs[inputCursor++] : '';
      return { type: 'str', value: String(nextInput) };
    }

    // Check binary arithmetic outside quotes (+, -, *, /)
    const splitTopLevel = (
      text: string,
      operators: string[]
    ): { left: string; op: string; right: string } | null => {
      let inQ: string | null = null;
      let pDepth = 0;
      for (let i = text.length - 1; i >= 0; i--) {
        const c = text[i];
        if ((c === '"' || c === "'") && !inQ) inQ = c;
        else if (c === inQ) inQ = null;
        else if (!inQ) {
          if (c === ')') pDepth++;
          else if (c === '(') pDepth--;
          else if (pDepth === 0 && operators.includes(c)) {
            if (c === '-' && i === 0) continue;
            // Check if '-' follows another operator or '(' (unary negative number)
            const prevNonSpace = text.slice(0, i).trim().slice(-1);
            if (c === '-' && ['+', '-', '*', '/', '(', ','].includes(prevNonSpace)) {
              continue;
            }
            return {
              left: text.slice(0, i).trim(),
              op: c,
              right: text.slice(i + 1).trim(),
            };
          }
        }
      }
      return null;
    };

    const addSub = splitTopLevel(expr, ['+', '-']);
    if (addSub && addSub.left && addSub.right) {
      const lv = evalExpr(addSub.left, lineNum);
      const rv = evalExpr(addSub.right, lineNum);
      if (addSub.op === '+') {
        if (lv.type === 'str' && rv.type === 'str') {
          return { type: 'str', value: String(lv.value) + String(rv.value) };
        }
        if (
          (lv.type === 'int' || lv.type === 'float') &&
          (rv.type === 'int' || rv.type === 'float')
        ) {
          const isFloat = lv.type === 'float' || rv.type === 'float';
          return {
            type: isFloat ? 'float' : 'int',
            value: Number(lv.value) + Number(rv.value),
          };
        }
        throw {
          type: 'TypeError',
          message: `Line ${lineNum}: TypeError: cannot add ${lv.type} and ${rv.type}. Remember: input() returns a string — convert numbers with int() or float(), or remove quotation marks.`,
          pattern: 'still_quoted',
        };
      } else {
        if (
          (lv.type === 'int' || lv.type === 'float') &&
          (rv.type === 'int' || rv.type === 'float')
        ) {
          const isFloat = lv.type === 'float' || rv.type === 'float';
          return {
            type: isFloat ? 'float' : 'int',
            value: Number(lv.value) - Number(rv.value),
          };
        }
        throw {
          type: 'TypeError',
          message: `Line ${lineNum}: TypeError: unsupported operand types for -: '${lv.type}' and '${rv.type}'.`,
          pattern: 'missing_int',
        };
      }
    }

    const mulDiv = splitTopLevel(expr, ['*', '/']);
    if (mulDiv && mulDiv.left && mulDiv.right) {
      const lv = evalExpr(mulDiv.left, lineNum);
      const rv = evalExpr(mulDiv.right, lineNum);
      if (
        (lv.type === 'int' || lv.type === 'float') &&
        (rv.type === 'int' || rv.type === 'float')
      ) {
        if (mulDiv.op === '*') {
          const isFloat = lv.type === 'float' || rv.type === 'float';
          return {
            type: isFloat ? 'float' : 'int',
            value: Number(lv.value) * Number(rv.value),
          };
        } else {
          if (Number(rv.value) === 0) {
            throw {
              type: 'ZeroDivisionError',
              message: `Line ${lineNum}: ZeroDivisionError: division by zero.`,
            };
          }
          return {
            type: 'float',
            value: Number(lv.value) / Number(rv.value),
          };
        }
      }
      throw {
        type: 'TypeError',
        message: `Line ${lineNum}: TypeError: cannot multiply/divide '${lv.type}' and '${rv.type}'. Did you forget int() or float() around input()?`,
        pattern: 'missing_int',
      };
    }

    // Detect "width x height" mistake
    if (/^[a-zA-Z_]\w*\s+x\s+[a-zA-Z0-9_]+$/.test(expr)) {
      throw {
        type: 'SyntaxError',
        message: `Line ${lineNum}: SyntaxError: 'x' is not a multiplication operator in Python. Use '*' instead.`,
        pattern: 'used_x_multiply',
      };
    }

    // String literal
    if (
      (expr.startsWith('"') && expr.endsWith('"')) ||
      (expr.startsWith("'") && expr.endsWith("'"))
    ) {
      return { type: 'str', value: expr.slice(1, -1) };
    }

    // Integer literal
    if (/^-?\d+$/.test(expr)) {
      return { type: 'int', value: parseInt(expr, 10) };
    }

    // Float literal
    if (/^-?\d+\.\d+$/.test(expr)) {
      return { type: 'float', value: parseFloat(expr) };
    }

    // Variable lookup
    if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(expr)) {
      if (expr in env) {
        return env[expr];
      }
      throw {
        type: 'NameError',
        message: `Line ${lineNum}: NameError: name '${expr}' is not defined. Did you forget quotation marks around text, or use a variable before setting it?`,
        pattern: 'unquoted_string',
      };
    }

    throw {
      type: 'SyntaxError',
      message: `Line ${lineNum}: SyntaxError: could not evaluate '${expr}'.`,
    };
  };

  const evalCondition = (condRaw: string, lineNum: number): boolean => {
    const cond = condRaw.trim();
    if (/\band\b/.test(cond)) {
      const parts = cond.split(/\band\b/);
      return parts.every((p) => evalCondition(p, lineNum));
    }
    if (/\bor\b/.test(cond)) {
      const parts = cond.split(/\bor\b/);
      return parts.some((p) => evalCondition(p, lineNum));
    }

    const match = cond.match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
    if (!match) {
      // Allow direct Boolean variable or literal condition like `if is_ready:` or `while active:`
      const val = evalExpr(cond, lineNum);
      if (val.type === 'bool') return Boolean(val.value);
      throw {
        type: 'SyntaxError',
        message: `Line ${lineNum}: SyntaxError: invalid condition '${cond}'.`,
      };
    }

    const [, leftRaw, op, rightRaw] = match;
    const lv = evalExpr(leftRaw, lineNum);
    const rv = evalExpr(rightRaw, lineNum);

    if (op === '==') {
      if (
        (lv.type === 'int' || lv.type === 'float') &&
        (rv.type === 'int' || rv.type === 'float')
      ) {
        return Number(lv.value) === Number(rv.value);
      }
      return lv.type === rv.type && lv.value === rv.value;
    }
    if (op === '!=') {
      if (
        (lv.type === 'int' || lv.type === 'float') &&
        (rv.type === 'int' || rv.type === 'float')
      ) {
        return Number(lv.value) !== Number(rv.value);
      }
      return lv.type !== rv.type || lv.value !== rv.value;
    }

    if (
      (lv.type === 'int' || lv.type === 'float') &&
      (rv.type === 'int' || rv.type === 'float')
    ) {
      const ln = Number(lv.value);
      const rn = Number(rv.value);
      if (op === '>=') return ln >= rn;
      if (op === '<=') return ln <= rn;
      if (op === '>') return ln > rn;
      if (op === '<') return ln < rn;
    }

    throw {
      type: 'TypeError',
      message: `Line ${lineNum}: TypeError: '${op}' not supported between '${lv.type}' and '${rv.type}'. Remember: input() returns a string — convert numbers with int() or float()!`,
      pattern: 'missing_int',
    };
  };

  // Parse non-empty lines with indentation
  interface ParsedLine {
    lineNumber: number; // 1-based
    indent: number;
    text: string;
  }

  const parsedLines: ParsedLine[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indentMatch = raw.match(/^( *)/);
    const indent = indentMatch ? indentMatch[1].length : 0;
    parsedLines.push({ lineNumber: i + 1, indent, text: trimmed });
  }

  const executeBlock = (
    startIndex: number,
    expectedIndent: number
  ): { nextIndex: number; didBreak: boolean } => {
    let idx = startIndex;
    while (idx < parsedLines.length) {
      const current = parsedLines[idx];
      if (current.indent < expectedIndent) {
        break;
      }
      if (current.indent > expectedIndent) {
        throw {
          type: 'IndentationError',
          message: `Line ${current.lineNumber}: IndentationError: unexpected indent. Make sure lines at the same level have matching indentation (4 spaces inside blocks).`,
          pattern: 'missing_indent',
        };
      }

      const { text, lineNumber } = current;

      // import random
      if (text === 'import random') {
        idx++;
        continue;
      }

      // break statement
      if (text === 'break') {
        return { nextIndex: idx + 1, didBreak: true };
      }

      // Robot commands
      if (text === 'move_right()') {
        applyRobotMove(1, 0, 'E');
        idx++;
        continue;
      }
      if (text === 'move_left()') {
        applyRobotMove(-1, 0, 'W');
        idx++;
        continue;
      }
      if (text === 'move_down()') {
        applyRobotMove(0, 1, 'S');
        idx++;
        continue;
      }
      if (text === 'move_up()') {
        applyRobotMove(0, -1, 'N');
        idx++;
        continue;
      }

      // print(...) statement
      if (/^print\s*\((.*)\)$/.test(text)) {
        const inner = text.replace(/^print\s*\(/, '').slice(0, -1).trim();
        if (!inner) {
          outputLines.push('');
          idx++;
          continue;
        }
        // Split top-level commas
        const args: string[] = [];
        let cur = '';
        let inQ: string | null = null;
        let pDepth = 0;
        for (const c of inner) {
          if ((c === '"' || c === "'") && !inQ) {
            inQ = c;
            cur += c;
          } else if (c === inQ) {
            inQ = null;
            cur += c;
          } else if (!inQ && c === '(') {
            pDepth++;
            cur += c;
          } else if (!inQ && c === ')') {
            pDepth--;
            cur += c;
          } else if (!inQ && pDepth === 0 && c === ',') {
            args.push(cur.trim());
            cur = '';
          } else {
            cur += c;
          }
        }
        if (cur.trim()) args.push(cur.trim());

        const evaluatedArgs = args.map((a) => formatSimValue(evalExpr(a, lineNumber)));
        outputLines.push(evaluatedArgs.join(' '));
        idx++;
        continue;
      }

      // if / elif / else chain
      if (text.startsWith('if ')) {
        let branchTaken = false;
        let didBreakInBranch = false;

        const processChildBlock = (headerIdx: number, shouldExecute: boolean): number => {
          const bodyStart = headerIdx + 1;
          if (
            bodyStart >= parsedLines.length ||
            parsedLines[bodyStart].indent <= expectedIndent
          ) {
            throw {
              type: 'IndentationError',
              message: `Line ${
                bodyStart < parsedLines.length
                  ? parsedLines[bodyStart].lineNumber
                  : parsedLines[headerIdx].lineNumber
              }: IndentationError: expected an indented block (4 spaces) after '${
                parsedLines[headerIdx].text
              }'.`,
              pattern: 'missing_indent',
            };
          }
          const childIndent = parsedLines[bodyStart].indent;
          if (shouldExecute) {
            const res = executeBlock(bodyStart, childIndent);
            if (res.didBreak) didBreakInBranch = true;
            return res.nextIndex;
          } else {
            let skipIdx = bodyStart;
            while (
              skipIdx < parsedLines.length &&
              parsedLines[skipIdx].indent >= childIndent
            ) {
              skipIdx++;
            }
            return skipIdx;
          }
        };

        const ifCond = text.slice(3, -1).trim();
        const ifResult = evalCondition(ifCond, lineNumber);
        branchTaken = ifResult;
        idx = processChildBlock(idx, ifResult);

        while (
          idx < parsedLines.length &&
          parsedLines[idx].indent === expectedIndent &&
          (parsedLines[idx].text.startsWith('elif ') ||
            parsedLines[idx].text === 'else:')
        ) {
          const branchLine = parsedLines[idx];
          if (branchLine.text.startsWith('elif ')) {
            const elifCond = branchLine.text.slice(5, -1).trim();
            const shouldRun = !branchTaken && evalCondition(elifCond, branchLine.lineNumber);
            if (shouldRun) branchTaken = true;
            idx = processChildBlock(idx, shouldRun);
          } else {
            const shouldRun = !branchTaken;
            if (shouldRun) branchTaken = true;
            idx = processChildBlock(idx, shouldRun);
            break;
          }
        }

        if (didBreakInBranch) {
          return { nextIndex: idx, didBreak: true };
        }
        continue;
      }

      // for <var> in range(...):
      if (text.startsWith('for ')) {
        const forMatch = text.match(
          /^for\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+in\s+range\s*\((.+)\)\s*:$/
        );
        if (!forMatch) {
          throw {
            type: 'SyntaxError',
            message: `Line ${lineNumber}: SyntaxError: invalid for loop syntax. Expected 'for variable in range(...):'`,
          };
        }
        const [, loopVar, rangeArgsRaw] = forMatch;
        const rangeArgs = rangeArgsRaw
          .split(',')
          .map((arg) => {
            const v = evalExpr(arg.trim(), lineNumber);
            if (v.type !== 'int') {
              throw {
                type: 'TypeError',
                message: `Line ${lineNumber}: range() arguments must be integers.`,
              };
            }
            return Number(v.value);
          });

        let start = 0;
        let stop = 0;
        let step = 1;
        if (rangeArgs.length === 1) {
          stop = rangeArgs[0];
        } else if (rangeArgs.length === 2) {
          start = rangeArgs[0];
          stop = rangeArgs[1];
        } else if (rangeArgs.length === 3) {
          start = rangeArgs[0];
          stop = rangeArgs[1];
          step = rangeArgs[2];
        } else {
          throw {
            type: 'TypeError',
            message: `Line ${lineNumber}: range() takes 1 to 3 arguments.`,
          };
        }

        if (step === 0) {
          throw {
            type: 'ValueError',
            message: `Line ${lineNumber}: ValueError: range() arg 3 must not be zero.`,
          };
        }

        const bodyStart = idx + 1;
        if (
          bodyStart >= parsedLines.length ||
          parsedLines[bodyStart].indent <= expectedIndent
        ) {
          throw {
            type: 'IndentationError',
            message: `Line ${
              bodyStart < parsedLines.length
                ? parsedLines[bodyStart].lineNumber
                : lineNumber
            }: IndentationError: expected an indented block (4 spaces) inside the for loop.`,
            pattern: 'missing_indent',
          };
        }

        const childIndent = parsedLines[bodyStart].indent;
        let afterLoopIdx = bodyStart;
        while (
          afterLoopIdx < parsedLines.length &&
          parsedLines[afterLoopIdx].indent >= childIndent
        ) {
          afterLoopIdx++;
        }

        let iterations = 0;
        const maxIterations = 60;
        const valuesGenerated: number[] = [];
        const visIterations: ForRangeVisualisation['iterations'] = [];

        let val = start;
        for (
          ;
          step > 0 ? val < stop : val > stop;
          val += step
        ) {
          if (++iterations > maxIterations) break;
          valuesGenerated.push(val);
          const beforeOutLen = outputLines.length;
          env[loopVar] = { type: 'int', value: val };
          const res = executeBlock(bodyStart, childIndent);
          const printedThisStep = outputLines.slice(beforeOutLen).join(', ');
          visIterations.push({
            iterationNumber: iterations,
            variableValue: val,
            printedOutput: printedThisStep || undefined,
          });
          if (res.didBreak) {
            break;
          }
        }

        if (!capturedLoopVis) {
          capturedLoopVis = {
            kind: 'for_range',
            loopVariable: loopVar,
            start,
            stop,
            step,
            valuesGenerated,
            excludedValue: val,
            iterations: visIterations,
            summaryText: `Start = ${start} • Stop = ${stop} (excluded) • Step = ${step > 0 ? `+${step}` : step}. At ${ loopVar } = ${val}, ${val} reaches/passes the excluded stop value (${stop}), so the loop stops!`,
          };
        }

        idx = afterLoopIdx;
        continue;
      }

      // while <condition>:
      if (text.startsWith('while ')) {
        const condText = text.slice(6, -1).trim();
        const bodyStart = idx + 1;
        if (
          bodyStart >= parsedLines.length ||
          parsedLines[bodyStart].indent <= expectedIndent
        ) {
          throw {
            type: 'IndentationError',
            message: `Line ${
              bodyStart < parsedLines.length
                ? parsedLines[bodyStart].lineNumber
                : lineNumber
            }: IndentationError: expected an indented block (4 spaces) inside the while loop.`,
            pattern: 'missing_indent',
          };
        }

        const childIndent = parsedLines[bodyStart].indent;
        let afterLoopIdx = bodyStart;
        while (
          afterLoopIdx < parsedLines.length &&
          parsedLines[afterLoopIdx].indent >= childIndent
        ) {
          afterLoopIdx++;
        }

        // Identify tracked loop variable from condition (first identifier in condition)
        const varMatch = condText.match(/\b([a-zA-Z_][a-zA-Z0-9_]*)\b/);
        const trackedVar =
          varMatch && !['True', 'False', 'and', 'or'].includes(varMatch[1])
            ? varMatch[1]
            : Object.keys(env)[0] || 'counter';

        const bodyLinesText = parsedLines
          .slice(bodyStart, afterLoopIdx)
          .map((l) => l.text)
          .join('; ');

        const visSteps: WhileLoopVisualisation['steps'] = [];
        let iterations = 0;
        const maxWhileIterations = 35;

        while (true) {
          const currentValStr =
            trackedVar in env ? formatSimValue(env[trackedVar]) : '(unset)';
          const condResult = evalCondition(condText, lineNumber);

          if (!condResult) {
            if (visSteps.length < 10) {
              visSteps.push({
                stepNumber: iterations + 1,
                currentValue: `${trackedVar} = ${currentValStr}`,
                conditionChecked: condText,
                conditionResult: false,
                codeExecuted: 'Loop ends (condition is False)',
                updatedValue: `${trackedVar} remains ${currentValStr}`,
              });
            }
            break;
          }

          iterations++;
          if (iterations > maxWhileIterations) {
            capturedLoopVis = {
              kind: 'while_loop',
              variableName: trackedVar,
              conditionText: condText,
              isInfiniteLoop: true,
              steps: visSteps.slice(0, 6),
              summaryText: `Infinite Loop Stopped! '${condText}' stayed True for over ${maxWhileIterations} iterations because '${trackedVar}' did not move towards stopping the loop.`,
            };
            throw {
              type: 'InfiniteLoopError',
              message: `Line ${lineNumber}: Infinite Loop Detected! Your while loop ran over ${maxWhileIterations} times without stopping. Make sure your counter variable (${trackedVar}) is updated inside the while loop!`,
              pattern: 'infinite_loop',
            };
          }

          const beforeOutLen = outputLines.length;
          const res = executeBlock(bodyStart, childIndent);
          const printedThisStep = outputLines.slice(beforeOutLen).join(', ');
          const updatedValStr =
            trackedVar in env ? formatSimValue(env[trackedVar]) : '(unset)';

          if (visSteps.length < 8) {
            visSteps.push({
              stepNumber: iterations,
              currentValue: `${trackedVar} = ${currentValStr}`,
              conditionChecked: condText,
              conditionResult: true,
              codeExecuted: printedThisStep
                ? `Printed: ${printedThisStep}`
                : bodyLinesText,
              updatedValue: `${trackedVar} = ${updatedValStr}`,
              didBreak: res.didBreak,
            });
          }

          if (res.didBreak) {
            break;
          }
        }

        if (!capturedLoopVis) {
          capturedLoopVis = {
            kind: 'while_loop',
            variableName: trackedVar,
            conditionText: condText,
            isInfiniteLoop: false,
            steps: visSteps,
            summaryText: `The while loop checked '${condText}' before each iteration, updated '${trackedVar}', and stopped cleanly once the condition became False (or hit break).`,
          };
        }

        idx = afterLoopIdx;
        continue;
      }

      // Augmented assignment: var += expr or var -= expr
      const augMatch = text.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*(\+=|-=)\s*(.+)$/);
      if (augMatch) {
        const [, varName, op, rhs] = augMatch;
        if (!(varName in env)) {
          throw {
            type: 'NameError',
            message: `Line ${lineNumber}: NameError: name '${varName}' is not defined before '${op}'.`,
          };
        }
        const currentVal = env[varName];
        const deltaVal = evalExpr(rhs, lineNumber);
        if (
          (currentVal.type === 'int' || currentVal.type === 'float') &&
          (deltaVal.type === 'int' || deltaVal.type === 'float')
        ) {
          const isFloat = currentVal.type === 'float' || deltaVal.type === 'float';
          const nextNum =
            op === '+='
              ? Number(currentVal.value) + Number(deltaVal.value)
              : Number(currentVal.value) - Number(deltaVal.value);
          env[varName] = { type: isFloat ? 'float' : 'int', value: nextNum };
          idx++;
          continue;
        }
        throw {
          type: 'TypeError',
          message: `Line ${lineNumber}: TypeError: cannot use '${op}' with ${currentVal.type} and ${deltaVal.type}.`,
        };
      }

      // Variable assignment: var = expr
      const assignMatch = text.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
      if (assignMatch) {
        const [, varName, rhs] = assignMatch;
        env[varName] = evalExpr(rhs, lineNumber);
        idx++;
        continue;
      }

      throw {
        type: 'SyntaxError',
        message: `Line ${lineNumber}: SyntaxError: unrecognised Python statement '${text}'.`,
      };
    }

    return { nextIndex: idx, didBreak: false };
  };

  try {
    if (parsedLines.length === 0) {
      return {
        ok: false,
        outputLines: [],
        errorType: 'EmptyCode',
        errorMessage: 'Your code editor is empty! Reset the code and try again.',
      };
    }
    executeBlock(0, 0);

    if (robotConfig && robotState) {
      if (robotState.crashed) {
        return {
          ok: false,
          outputLines: [robotState.crashReason],
          errorType: 'RobotError',
          errorMessage: robotState.crashReason,
          errorPattern: robotState.crashPattern,
          robotPath: robotState.path,
        };
      }
      const reachedGoal =
        robotState.x === robotConfig.goal.x && robotState.y === robotConfig.goal.y;
      if (reachedGoal) {
        outputLines.push(`Goal reached at (${robotConfig.goal.x}, ${robotConfig.goal.y})!`);
      } else {
        return {
          ok: false,
          outputLines: [
            `Robo-Py stopped at (${robotState.x}, ${robotState.y}) instead of (${robotConfig.goal.x}, ${robotConfig.goal.y}).`,
          ],
          errorType: 'RobotIncomplete',
          errorMessage: `Robo-Py stopped at (${robotState.x}, ${robotState.y}). Keep moving to reach the portal at (${robotConfig.goal.x}, ${robotConfig.goal.y})!`,
          errorPattern: 'not_at_goal',
          robotPath: robotState.path,
        };
      }
    }

    return {
      ok: true,
      outputLines,
      loopVisualisation: capturedLoopVis,
      robotPath: robotState?.path,
    };
  } catch (err: unknown) {
    const simErr = err as { type?: string; message?: string; pattern?: string };
    return {
      ok: false,
      outputLines,
      errorType: simErr.type || 'RuntimeError',
      errorMessage: simErr.message || 'An error occurred while running your code.',
      errorPattern: simErr.pattern,
      loopVisualisation: capturedLoopVis,
      robotPath: robotState?.path,
    };
  }
}

/**
 * Validates a student submission against a Challenge's requirements:
 * 1. Handles Predict the Output (TYPE A) & Spot the Bug (TYPE F) directly
 * 2. Checks non-empty code and required concepts/tokens
 * 3. Runs deterministic Python simulator and generates loop visualisations
 * 4. Returns clear, supportive British English feedback and educational explanation
 */
export function validateChallengeSubmission(
  challenge: Challenge,
  submittedCodeOrPrediction: string
): ValidationResult {
  const trimmedSubmission = submittedCodeOrPrediction.trim();
  const defaultExplanation = challenge.explanation || challenge.successFeedback;

  // Engine: Predict the Output (TYPE A)
  if (challenge.engineType === 'predict_output') {
    const cleanPred = trimmedSubmission
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .join('\n');

    const expectedClean = challenge.expectedOutput
      .split(/\r?\n/)
      .map((l) => l.trim())
      .join('\n');

    // Run simulator on initialLines so loopVisualisation is available after answering
    const traceSim = simulatePythonProgram(
      challenge.initialLines.join('\n'),
      challenge.simulatedInputs || [],
      undefined,
      challenge.simulatedRandomValues || []
    );
    const loopVis = challenge.loopVisualisation || traceSim.loopVisualisation;

    if (cleanPred === expectedClean) {
      return {
        isValid: true,
        syntaxValid: true,
        conceptValid: true,
        outputValid: true,
        terminalOutput: challenge.expectedOutput,
        feedbackMessage: challenge.successFeedback,
        educationalExplanation: defaultExplanation,
        passedTestCases: challenge.testCases.length,
        totalTestCases: challenge.testCases.length,
        loopVisualisation: loopVis,
      };
    }

    if (cleanPred.includes('"') || cleanPred.includes("'")) {
      const quoteRule = challenge.errorFeedbackRules.find(
        (r) => r.pattern === 'included_quotes'
      );
      if (quoteRule) {
        return {
          isValid: false,
          syntaxValid: true,
          conceptValid: true,
          outputValid: false,
          terminalOutput: cleanPred,
          feedbackMessage: quoteRule.message,
          educationalExplanation: defaultExplanation,
          matchedErrorRule: quoteRule.pattern,
          passedTestCases: 0,
          totalTestCases: challenge.testCases.length,
          loopVisualisation: loopVis,
        };
      }
    }

    const firstRule = challenge.errorFeedbackRules[0];
    return {
      isValid: false,
      syntaxValid: true,
      conceptValid: true,
      outputValid: false,
      terminalOutput: cleanPred || '(No prediction entered)',
      feedbackMessage:
        firstRule?.message ||
        'Not quite! Trace each line from top to bottom and check what print() displays.',
      educationalExplanation: defaultExplanation,
      matchedErrorRule: firstRule?.pattern,
      passedTestCases: 0,
      totalTestCases: challenge.testCases.length,
      loopVisualisation: loopVis,
    };
  }

  // Engine: Spot the Bug (TYPE F) — supports interactive SPOT_BUG selection OR fixed Python code
  if (
    challenge.engineType === 'spot_the_bug' &&
    challenge.spotBugConfig &&
    trimmedSubmission.startsWith('SPOT_BUG:')
  ) {
    const match = trimmedSubmission.match(/^SPOT_BUG:line=(-?\d+):option=(.*)$/);
    const lineIdx = match ? parseInt(match[1], 10) : -1;
    const optionId = match ? match[2] : '';

    const config = challenge.spotBugConfig;
    const lineOk = config.buggyLineIndices.includes(lineIdx);
    const chosenOption = config.options.find((o) => o.id === optionId);

    // Build loop visualisation from canonical solution or challenge override
    const traceSim = simulatePythonProgram(
      challenge.correctSolution,
      challenge.simulatedInputs || [],
      undefined,
      challenge.simulatedRandomValues || []
    );
    const loopVis = challenge.loopVisualisation || traceSim.loopVisualisation;

    if (lineIdx < 0) {
      return {
        isValid: false,
        syntaxValid: false,
        conceptValid: false,
        outputValid: false,
        terminalOutput: 'Step 1: Click the line of code that has the bug.',
        feedbackMessage: 'Click on the line of code where the bug happens first!',
        educationalExplanation: defaultExplanation,
        passedTestCases: 0,
        totalTestCases: challenge.testCases.length,
      };
    }

    if (!chosenOption) {
      return {
        isValid: false,
        syntaxValid: false,
        conceptValid: false,
        outputValid: false,
        terminalOutput: `Selected Line ${lineIdx + 1}. Now choose why the bug happens.`,
        feedbackMessage: 'Now select the explanation for why that line causes a bug!',
        educationalExplanation: defaultExplanation,
        passedTestCases: 0,
        totalTestCases: challenge.testCases.length,
      };
    }

    if (!lineOk) {
      const targetLinesHuman = config.buggyLineIndices.map((i) => i + 1).join(' or ');
      return {
        isValid: false,
        syntaxValid: false,
        conceptValid: false,
        outputValid: false,
        terminalOutput: `Inspected Line ${lineIdx + 1}: "${challenge.initialLines[lineIdx] || ''}"`,
        feedbackMessage: `Line ${lineIdx + 1} is not where the problem is. Look closely at Line ${targetLinesHuman}!`,
        educationalExplanation: defaultExplanation,
        matchedErrorRule: 'wrong_line',
        passedTestCases: 0,
        totalTestCases: challenge.testCases.length,
        loopVisualisation: loopVis,
      };
    }

    if (!chosenOption.isCorrect) {
      return {
        isValid: false,
        syntaxValid: true,
        conceptValid: false,
        outputValid: false,
        terminalOutput: `Line ${lineIdx + 1} spotted! Checking explanation...`,
        feedbackMessage: chosenOption.feedback,
        educationalExplanation: defaultExplanation,
        matchedErrorRule: 'wrong_explanation',
        passedTestCases: 0,
        totalTestCases: challenge.testCases.length,
        loopVisualisation: loopVis,
      };
    }

    return {
      isValid: true,
      syntaxValid: true,
      conceptValid: true,
      outputValid: true,
      terminalOutput: `Bug spotted on Line ${lineIdx + 1}!\nExpected Output when fixed:\n${challenge.expectedOutput}`,
      feedbackMessage: `${chosenOption.feedback} ${challenge.successFeedback}`,
      educationalExplanation: defaultExplanation,
      passedTestCases: challenge.testCases.length,
      totalTestCases: challenge.testCases.length,
      loopVisualisation: loopVis,
    };
  }

  // All code-based engines (Bug Hunter, Fix Indentation, Code Builder, Missing Code, Build Code, Robot Programmer, Final Boss, or code submission on Spot the Bug)
  const simResult = simulatePythonProgram(
    submittedCodeOrPrediction,
    challenge.simulatedInputs || [],
    challenge.robotConfig,
    challenge.simulatedRandomValues || []
  );
  const loopVis = challenge.loopVisualisation || simResult.loopVisualisation;

  // Check if simulation had syntax or runtime errors
  if (!simResult.ok) {
    const matchedRule = challenge.errorFeedbackRules.find(
      (r) => r.pattern === simResult.errorPattern
    );
    return {
      isValid: false,
      syntaxValid: false,
      conceptValid: false,
      outputValid: false,
      terminalOutput:
        simResult.outputLines.length > 0
          ? `${simResult.outputLines.join('\n')}\n${simResult.errorMessage}`
          : simResult.errorMessage || 'Error in code.',
      feedbackMessage:
        matchedRule?.message ||
        simResult.errorMessage ||
        'Almost! Check your syntax and try again.',
      educationalExplanation: defaultExplanation,
      matchedErrorRule: matchedRule?.pattern || simResult.errorPattern,
      passedTestCases: 0,
      totalTestCases: challenge.testCases.length,
      loopVisualisation: loopVis,
      robotPath: simResult.robotPath,
    };
  }

  // Check required tokens/concepts so students cannot just delete the program and print the answer
  const normalisedSubmitted = normalisePythonProgram(submittedCodeOrPrediction);
  const missingTokens = challenge.requiredTokens.filter(
    (token) =>
      !normalisedSubmitted.includes(token) &&
      !submittedCodeOrPrediction.includes(token)
  );

  const actualOutput = simResult.outputLines.join('\n').trim();
  const expectedOutput = challenge.expectedOutput.trim();
  const outputMatches =
    actualOutput === expectedOutput ||
    Boolean(
      challenge.acceptedOutputs?.some((ao) => ao.trim() === actualOutput)
    );

  // Also check if normalised code matches any accepted equivalent directly
  const canonicalNorm = normalisePythonProgram(challenge.correctSolution);
  const eqNorms = [
    canonicalNorm,
    ...challenge.acceptedEquivalents.map(normalisePythonProgram),
  ];
  const matchesEquivalentDirectly = eqNorms.includes(normalisedSubmitted);

  if (missingTokens.length > 0 && !matchesEquivalentDirectly) {
    const intRule = challenge.errorFeedbackRules.find(
      (r) => r.pattern === 'missing_int'
    );
    if ((missingTokens.includes('int') || missingTokens.includes('float')) && intRule) {
      return {
        isValid: false,
        syntaxValid: true,
        conceptValid: false,
        outputValid: outputMatches,
        terminalOutput: actualOutput,
        feedbackMessage: intRule.message,
        educationalExplanation: defaultExplanation,
        matchedErrorRule: intRule.pattern,
        passedTestCases: 0,
        totalTestCases: challenge.testCases.length,
        loopVisualisation: loopVis,
        robotPath: simResult.robotPath,
      };
    }

    const firstRule = challenge.errorFeedbackRules[0];
    return {
      isValid: false,
      syntaxValid: true,
      conceptValid: false,
      outputValid: outputMatches,
      terminalOutput: actualOutput,
      feedbackMessage:
        firstRule?.message ||
        `Your code ran, but make sure you include: ${missingTokens.join(', ')}`,
      educationalExplanation: defaultExplanation,
      matchedErrorRule: firstRule?.pattern || 'missing_concept',
      passedTestCases: 0,
      totalTestCases: challenge.testCases.length,
      loopVisualisation: loopVis,
      robotPath: simResult.robotPath,
    };
  }

  if (!outputMatches && !matchesEquivalentDirectly) {
    const firstRule = challenge.errorFeedbackRules[0];
    return {
      isValid: false,
      syntaxValid: true,
      conceptValid: true,
      outputValid: false,
      terminalOutput: actualOutput || '(No output printed)',
      feedbackMessage:
        firstRule?.message ||
        `Your code ran without errors, but printed "${actualOutput || 'nothing'}" instead of "${expectedOutput}".`,
      educationalExplanation: defaultExplanation,
      matchedErrorRule: firstRule?.pattern || 'wrong_output',
      passedTestCases: 0,
      totalTestCases: challenge.testCases.length,
      loopVisualisation: loopVis,
      robotPath: simResult.robotPath,
    };
  }

  return {
    isValid: true,
    syntaxValid: true,
    conceptValid: true,
    outputValid: true,
    terminalOutput: actualOutput,
    feedbackMessage: challenge.successFeedback,
    educationalExplanation: defaultExplanation,
    passedTestCases: challenge.testCases.length,
    totalTestCases: challenge.testCases.length,
    loopVisualisation: loopVis,
    robotPath: simResult.robotPath,
  };
}
