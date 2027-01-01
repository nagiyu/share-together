import type {
  CreateGroupInput,
  CreateGroupListInput,
  CreateGroupMembershipInput,
  CreatePersonalListInput,
  CreateTodoItemInput,
  CreateUserInput,
} from '@nagiyu/share-together-core';
import { EntityAlreadyExistsError, InvalidEntityDataError } from '@nagiyu/aws';
import { NextResponse } from 'next/server';
import { createValidationErrorResponse } from '@/lib/api/responses';
import { getSessionOrUnauthorized } from '@/lib/auth/session';
import { ERROR_MESSAGES } from '@/lib/constants/errors';
import {
  createGroupRepository,
  createListRepository,
  createMembershipRepository,
  createTodoRepository,
  createUserRepository,
  resetInMemoryRepositories,
} from '@nagiyu/share-together-core';

type ResetSeedData = {
  users?: CreateUserInput[];
  groups?: CreateGroupInput[];
  memberships?: CreateGroupMembershipInput[];
  personalLists?: CreatePersonalListInput[];
  groupLists?: CreateGroupListInput[];
  todos?: CreateTodoItemInput[];
};

function isTestMode(): boolean {
  return process.env.USE_IN_MEMORY_DB === 'true';
}

const SEED_KEYS = [
  'users',
  'groups',
  'memberships',
  'personalLists',
  'groupLists',
  'todos',
] as const satisfies readonly (keyof ResetSeedData)[];

function isResetSeedData(value: unknown): value is ResetSeedData {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return SEED_KEYS.every((key) => record[key] === undefined || Array.isArray(record[key]));
}

/**
 * 本文を読む。空にする前に呼び、本文が不正なら空にせずに 400 を返せるようにする。
 *
 * @returns 本文が不正なときは null
 */
async function parseSeedData(request: Request): Promise<ResetSeedData | null> {
  const contentLength = request.headers.get('content-length');
  if (!contentLength || contentLength === '0') {
    return {};
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return null;
  }
  if (body === null) {
    return {};
  }
  return isResetSeedData(body) ? body : null;
}

async function seedInMemoryData(seedData: ResetSeedData): Promise<void> {
  const userRepository = createUserRepository();
  const groupRepository = createGroupRepository();
  const membershipRepository = createMembershipRepository();
  const listRepository = createListRepository();
  const todoRepository = createTodoRepository();

  for (const user of seedData.users ?? []) {
    await userRepository.create(user);
  }
  for (const group of seedData.groups ?? []) {
    await groupRepository.create(group);
  }
  for (const membership of seedData.memberships ?? []) {
    await membershipRepository.create(membership);
  }
  for (const list of seedData.personalLists ?? []) {
    await listRepository.createPersonalList(list);
  }
  for (const list of seedData.groupLists ?? []) {
    await listRepository.createGroupList(list);
  }
  for (const todo of seedData.todos ?? []) {
    await todoRepository.create(todo);
  }
}

async function handleReset(request?: Request): Promise<NextResponse> {
  if (!isTestMode()) {
    return NextResponse.json(
      { error: 'NOT_FOUND', message: ERROR_MESSAGES.NOT_FOUND },
      { status: 404 }
    );
  }

  const sessionOrUnauthorized = await getSessionOrUnauthorized();
  if ('status' in sessionOrUnauthorized) {
    return sessionOrUnauthorized;
  }

  const seedData = request ? await parseSeedData(request) : {};
  if (seedData === null) {
    return createValidationErrorResponse();
  }

  resetInMemoryRepositories();
  try {
    await seedInMemoryData(seedData);
  } catch (error) {
    // 途中まで入った seed を残すと、次のテストが半端なデータの上で動くため、空に戻す
    resetInMemoryRepositories();
    if (error instanceof EntityAlreadyExistsError || error instanceof InvalidEntityDataError) {
      return createValidationErrorResponse();
    }
    throw error;
  }

  return NextResponse.json({ data: { success: true } });
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    return await handleReset(request);
  } catch (error) {
    console.error('/api/test/reset POST の実行に失敗しました', { error });
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', message: ERROR_MESSAGES.INTERNAL_SERVER_ERROR },
      { status: 500 }
    );
  }
}

export async function DELETE(): Promise<NextResponse> {
  try {
    return await handleReset();
  } catch (error) {
    console.error('/api/test/reset DELETE の実行に失敗しました', { error });
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', message: ERROR_MESSAGES.INTERNAL_SERVER_ERROR },
      { status: 500 }
    );
  }
}
