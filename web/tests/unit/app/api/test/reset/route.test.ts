/**
 * @jest-environment node
 */
jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      json: async () => body,
    }),
  },
}));

jest.mock('@/lib/auth/session', () => ({
  getSessionOrUnauthorized: jest.fn(),
}));

jest.mock('@nagiyu/share-together-core', () => ({
  createUserRepository: jest.fn(),
  createGroupRepository: jest.fn(),
  createMembershipRepository: jest.fn(),
  createListRepository: jest.fn(),
  createTodoRepository: jest.fn(),
  resetInMemoryRepositories: jest.fn(),
}));

import { EntityAlreadyExistsError, InvalidEntityDataError } from '@nagiyu/aws';
import { POST, DELETE } from '@/app/api/test/reset/route';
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

const mockGetSessionOrUnauthorized = getSessionOrUnauthorized as jest.MockedFunction<
  typeof getSessionOrUnauthorized
>;
const mockResetInMemoryRepositories = resetInMemoryRepositories as jest.MockedFunction<
  typeof resetInMemoryRepositories
>;

type SessionOrUnauthorized = Awaited<ReturnType<typeof getSessionOrUnauthorized>>;

const createRequest = (contentLength: string = '0', body?: unknown): Request =>
  ({
    headers: { get: (name: string) => (name === 'content-length' ? contentLength : null) },
    json: async () => body,
  }) as unknown as Request;

const createInvalidJsonRequest = (): Request =>
  ({
    headers: { get: (name: string) => (name === 'content-length' ? '10' : null) },
    json: async () => {
      throw new SyntaxError('Unexpected token');
    },
  }) as unknown as Request;

const mockUserCreate = jest.fn();
const mockGroupCreate = jest.fn();
const mockMembershipCreate = jest.fn();
const mockCreatePersonalList = jest.fn();
const mockCreateGroupList = jest.fn();
const mockTodoCreate = jest.fn();

const setUpRepositories = (): void => {
  (createUserRepository as jest.Mock).mockReturnValue({ create: mockUserCreate });
  (createGroupRepository as jest.Mock).mockReturnValue({ create: mockGroupCreate });
  (createMembershipRepository as jest.Mock).mockReturnValue({ create: mockMembershipCreate });
  (createListRepository as jest.Mock).mockReturnValue({
    createPersonalList: mockCreatePersonalList,
    createGroupList: mockCreateGroupList,
  });
  (createTodoRepository as jest.Mock).mockReturnValue({ create: mockTodoCreate });
};

const VALIDATION_ERROR_BODY = {
  error: 'VALIDATION_ERROR',
  message: ERROR_MESSAGES.VALIDATION_ERROR,
};

describe('POST /api/test/reset', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, USE_IN_MEMORY_DB: 'true' };
    mockGetSessionOrUnauthorized.mockResolvedValue({
      user: { id: 'user-1', email: 'test@example.com', name: 'テストユーザー' },
    } as SessionOrUnauthorized);
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  it('テストモード以外は 404 を { error, message } 形式で返す', async () => {
    process.env.USE_IN_MEMORY_DB = 'false';

    const response = await POST(createRequest());

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: 'NOT_FOUND',
      message: '対象のデータが見つかりません',
    });
  });

  it('リセットに成功した場合は success: true を返す', async () => {
    const response = await POST(createRequest());

    expect(mockResetInMemoryRepositories).toHaveBeenCalled();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { success: true } });
  });

  it('本文の seed を種類の順に登録する', async () => {
    setUpRepositories();
    const user = { userId: 'user-1' };
    const todo = { todoId: 'todo-1' };

    const response = await POST(createRequest('100', { users: [user], todos: [todo] }));

    expect(response.status).toBe(200);
    expect(mockResetInMemoryRepositories).toHaveBeenCalledTimes(1);
    expect(mockUserCreate).toHaveBeenCalledWith(user);
    expect(mockTodoCreate).toHaveBeenCalledWith(todo);
    expect(mockUserCreate.mock.invocationCallOrder[0]).toBeLessThan(
      mockTodoCreate.mock.invocationCallOrder[0]
    );
  });

  it('本文が null のときは空にするだけで成功する', async () => {
    const response = await POST(createRequest('4', null));

    expect(response.status).toBe(200);
    expect(mockResetInMemoryRepositories).toHaveBeenCalledTimes(1);
  });

  it('本文が JSON として壊れているときは、空にせずに 400 を返す', async () => {
    const response = await POST(createInvalidJsonRequest());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(VALIDATION_ERROR_BODY);
    expect(mockResetInMemoryRepositories).not.toHaveBeenCalled();
  });

  it.each([
    ['配列', [{ userId: 'user-1' }]],
    ['文字列', 'users'],
    ['配列でない項目を持つオブジェクト', { users: { userId: 'user-1' } }],
  ])('本文が %s のときは、空にせずに 400 を返す', async (_label, body) => {
    const response = await POST(createRequest('10', body));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(VALIDATION_ERROR_BODY);
    expect(mockResetInMemoryRepositories).not.toHaveBeenCalled();
  });

  it('seed が重複しているときは、途中まで入ったデータを空に戻して 400 を返す', async () => {
    setUpRepositories();
    mockUserCreate
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new EntityAlreadyExistsError('User', 'USER#user-1'));

    const response = await POST(
      createRequest('100', { users: [{ userId: 'user-1' }, { userId: 'user-1' }] })
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(VALIDATION_ERROR_BODY);
    expect(mockResetInMemoryRepositories).toHaveBeenCalledTimes(2);
  });

  it('seed の項目が足りないときは、空に戻して 400 を返す', async () => {
    setUpRepositories();
    mockUserCreate.mockRejectedValue(new InvalidEntityDataError('DefaultListID'));

    const response = await POST(createRequest('100', { users: [{ userId: 'user-1' }] }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(VALIDATION_ERROR_BODY);
    expect(mockResetInMemoryRepositories).toHaveBeenCalledTimes(2);
  });

  it('seed の登録が重複と項目の不足以外で失敗したときは、空に戻して 500 を返す', async () => {
    setUpRepositories();
    mockGroupCreate.mockRejectedValue(new Error('予期しないエラー'));

    const response = await POST(createRequest('100', { groups: [{ groupId: 'group-1' }] }));

    expect(response.status).toBe(500);
    expect(mockResetInMemoryRepositories).toHaveBeenCalledTimes(2);
  });

  it('例外発生時は 500 を { error, message } 形式で返す', async () => {
    mockGetSessionOrUnauthorized.mockRejectedValue(new Error('予期しないエラー'));

    const response = await POST(createRequest());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'サーバーエラーが発生しました',
    });
  });
});

describe('DELETE /api/test/reset', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, USE_IN_MEMORY_DB: 'true' };
    mockGetSessionOrUnauthorized.mockResolvedValue({
      user: { id: 'user-1', email: 'test@example.com', name: 'テストユーザー' },
    } as SessionOrUnauthorized);
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  it('テストモード以外は 404 を { error, message } 形式で返す', async () => {
    process.env.USE_IN_MEMORY_DB = 'false';

    const response = await DELETE();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: 'NOT_FOUND',
      message: '対象のデータが見つかりません',
    });
  });

  it('リセットに成功した場合は success: true を返す', async () => {
    const response = await DELETE();

    expect(mockResetInMemoryRepositories).toHaveBeenCalled();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { success: true } });
  });

  it('例外発生時は 500 を { error, message } 形式で返す', async () => {
    mockGetSessionOrUnauthorized.mockRejectedValue(new Error('予期しないエラー'));

    const response = await DELETE();

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'サーバーエラーが発生しました',
    });
  });
});
