import fs from 'fs';

type AuditResult =
  | { status: 'PASSED' }
  | { status: 'REJECTED'; issues: string[] };

const HTTP_MUTATION_METHOD_RE = /\b(POST|PUT|PATCH|DELETE)\b/;
const AUTH_HINT_RE =
  /\b(auth|authorize|authorization|getServerSession|requireAuth|verifyToken|clerk|next-auth)\b/i;
const PUBLIC_ENDPOINT_HINT_RE = /\b(public|health|status|webhook)\b/i;
const RAW_SQL_RE = /\b(queryRawUnsafe|executeRawUnsafe)\b/;
const RAW_SQL_WITH_TEMPLATE_RE = /\b(queryRaw|executeRaw)\s*`/;
const UNSAFE_INTERPOLATION_RE = /\$\{\s*(req|request|params|searchParams|body|input|payload)/i;
const ZOD_VALIDATION_RE =
  /\b(safeParse|parseAsync|safeParseAsync|schema\.parse|z\.object\(|zodResolver)\b/;

function isApiLikePath(filePath: string): boolean {
  return /[\\/](api|route)[\\/]/i.test(filePath);
}

/**
 * Skill: statikai biztonsági elemzés a generált kódon.
 */
export async function auditGeneratedCode(filePath: string): Promise<AuditResult> {
  const code = fs.readFileSync(filePath, 'utf8');
  const issues: string[] = [];
  const isApiFile = isApiLikePath(filePath);
  const hasMutation = HTTP_MUTATION_METHOD_RE.test(code);

  // 1) Auth check vizsgálat API végpontokra (ismert public kivételekkel).
  if (isApiFile && !PUBLIC_ENDPOINT_HINT_RE.test(filePath) && !AUTH_HINT_RE.test(code)) {
    issues.push('MISSING_AUTH_CHECK: Az API végpont nem ellenőrzi a jogosultságot.');
  }

  // 2) SQL injection kockázat: unsafe Prisma raw query, vagy gyanús interpoláció.
  if (RAW_SQL_RE.test(code)) {
    issues.push('SQL_INJECTION_RISK: queryRawUnsafe/executeRawUnsafe használat észlelve.');
  } else if (RAW_SQL_WITH_TEMPLATE_RE.test(code) && UNSAFE_INTERPOLATION_RE.test(code)) {
    issues.push('SQL_INJECTION_RISK: Dinamikus SQL interpoláció észlelve.');
  }

  // 3) Mutáló végpontoknál bemeneti validáció szükséges.
  if (hasMutation && !ZOD_VALIDATION_RE.test(code)) {
    issues.push('VALIDATION_MISSING: A bemeneti adatok nincsenek Zod-dal validálva.');
  }

  return issues.length > 0 ? { status: 'REJECTED', issues } : { status: 'PASSED' };
}
