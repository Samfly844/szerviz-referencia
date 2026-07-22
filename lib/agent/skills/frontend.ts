import fs from 'fs';
import path from 'path';
import { z } from 'zod';

const entityNameSchema = z
  .string()
  .trim()
  .min(1, 'Entity name is required.')
  .regex(/^[A-Za-z][A-Za-z0-9]*$/, 'Entity name must be PascalCase/alphanumeric.');

function toCamelCase(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

function toPlural(value: string): string {
  return value.endsWith('s') ? value : `${value}s`;
}

const hookOptionsSchema = z
  .object({
    schemaImportPath: z.string().trim().min(1).optional(),
    schemaExportName: z.string().trim().min(1).optional(),
    includeCrud: z.boolean().default(true),
    includeQueryParams: z.boolean().default(true)
  })
  .default({});

/**
 * Skill: Typed React SWR hook generation for an API endpoint.
 */
export async function createClientHook(
  entityName: string,
  options?: {
    schemaImportPath?: string;
    schemaExportName?: string;
    includeCrud?: boolean;
    includeQueryParams?: boolean;
  }
): Promise<string> {
  const validEntityName = entityNameSchema.parse(entityName);
  const lowerName = validEntityName.toLowerCase();
  const camelName = toCamelCase(validEntityName);
  const pluralKey = toPlural(camelName);
  const pluralRoute = toPlural(lowerName);
  const resolvedOptions = hookOptionsSchema.parse(options);
  const schemaExportName = resolvedOptions.schemaExportName ?? `${validEntityName}Schema`;
  const hasSchemaImport = Boolean(resolvedOptions.schemaImportPath);

  const targetPath = path.join(process.cwd(), `hooks/use-${lowerName}.ts`);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });

  const codeTemplate = `'use client';
import useSWR from 'swr';
${hasSchemaImport ? `import { z } from 'zod';
import { ${schemaExportName} } from '${resolvedOptions.schemaImportPath}';` : ''}

type ${validEntityName} = ${hasSchemaImport ? `z.infer<typeof ${schemaExportName}>` : 'Record<string, unknown>'};
type ${validEntityName}List = ${validEntityName}[];
type ${validEntityName}CreateInput = Omit<${validEntityName}, 'id'>;
type ${validEntityName}UpdateInput = Partial<${validEntityName}CreateInput>;

type QueryParams = {
  page?: number;
  pageSize?: number;
  search?: string;
};

const buildQueryString = (params?: QueryParams): string => {
  if (!params) {
    return '';
  }

  const query = new URLSearchParams();
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.pageSize !== undefined) query.set('pageSize', String(params.pageSize));
  if (params.search) query.set('search', params.search);

  const queryString = query.toString();
  return queryString ? \`?\${queryString}\` : '';
};

const fetcher = async <T>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(\`Failed to fetch \${url}: \${response.status}\`);
  }
  return response.json() as Promise<T>;
};

const jsonRequest = async <T>(
  url: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body?: unknown
): Promise<T> => {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });

  if (!response.ok) {
    throw new Error(\`Request failed (\${method}) for \${url}: \${response.status}\`);
  }

  return response.json() as Promise<T>;
};

export function use${validEntityName}(params?: QueryParams) {
  const endpoint = \`/api/${pluralRoute}\${buildQueryString(${resolvedOptions.includeQueryParams ? 'params' : 'undefined'})}\`;
  const { data, error, isLoading, mutate } = useSWR<${validEntityName}List>(
    endpoint,
    fetcher
  );

  ${resolvedOptions.includeCrud ? `const create = async (payload: ${validEntityName}CreateInput) => {
    const created = await jsonRequest<${validEntityName}>(\`/api/${pluralRoute}\`, 'POST', payload);
    await mutate();
    return created;
  };

  const update = async (id: string | number, payload: ${validEntityName}UpdateInput) => {
    const updated = await jsonRequest<${validEntityName}>(\`/api/${pluralRoute}/\${id}\`, 'PUT', payload);
    await mutate();
    return updated;
  };

  const remove = async (id: string | number) => {
    await jsonRequest<{ success: boolean }>(\`/api/${pluralRoute}/\${id}\`, 'DELETE');
    await mutate();
  };` : ''}

  return {
    ${pluralKey}: data ?? [],
    isLoading,
    isError: Boolean(error),
    error,
    refresh: mutate${resolvedOptions.includeCrud ? `,
    create,
    update,
    remove` : ''}
  };
}
`;

  fs.writeFileSync(targetPath, codeTemplate, 'utf8');
  return `Frontend hook created at ${targetPath}`;
}
