import fs from 'fs';
import path from 'path';

function prismaModelAccessor(entityName: string): string {
  if (!entityName) return entityName;
  return entityName.charAt(0).toLowerCase() + entityName.slice(1);
}

/**
 * Skill: Új API végpont generálása Zod validációval és Prisma logikával.
 * @param entityName Egyes számú Prisma modell neve (pl. User, Category).
 * @param fields Mezőnév → Zod builder utótag (pl. { name: "string", age: "number" }).
 */
export async function createApiEndpoint(
  entityName: string,
  fields: Record<string, string>
): Promise<string> {
  const segment = `${entityName.toLowerCase()}s`;
  const targetPath = path.join(process.cwd(), 'app', 'api', segment, 'route.ts');
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });

  const zodFields = Object.entries(fields)
    .map(([key, type]) => `  ${key}: z.${type}()`)
    .join(',\n');

  const prismaKey = prismaModelAccessor(entityName);

  const code = `import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';

const Schema = z.object({
${zodFields}
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = Schema.safeParse(body);
    if (!parsed.success) return NextResponse.json(parsed.error, { status: 400 });

    const result = await prisma.${prismaKey}.create({ data: parsed.data });
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: 'Server Error' }, { status: 500 });
  }
}
`;

  fs.writeFileSync(targetPath, code, 'utf8');
  return `Endpoint created at ${targetPath}`;
}
