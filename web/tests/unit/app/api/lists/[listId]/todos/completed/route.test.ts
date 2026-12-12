/**
 * @jest-environment node
 */

jest.mock('next/server', () => {
  class MockNextResponse {
    public status: number;
    private readonly body: unknown;

    constructor(body?: unknown, init?: { status?: number }) {
      this.status = init?.status ?? 200;
      this.body = body;
    }

    public static json(body: unknown, init?: { status?: number }): MockNextResponse {
      if (init?.status === 204) {
        throw new TypeError('Response constructor: Invalid response status code 204');
      }

      return new MockNextResponse(body, init);
    }

    public async json(): Promise<unknown> {
      return this.body;
    }
  }

  return { NextResponse: MockNextResponse };
});

jest.mock('@/lib/auth/session', () => ({
  getSessionOrUnauthorized: jest.fn(),
}));

jest.mock('@nagiyu/aws', () => ({
  ...jest.requireActual('@nagiyu/aws'),
  getDynamoDBDocumentClient: jest.fn(),
  reportErrorEvent: jest.fn().mockResolvedValue(null),
}));

jest.mock('@nagiyu/share-together-core', () => ({
  DynamoDBListRepository: jest.fn(),
  createListRepository: jest.fn(),
  DynamoDBTodoRepository: jest.fn(),
  createTodoRepository: jest.fn(),
  TodoService: jest.fn(),
}));

import { DELETE } from '@/app/api/lists/[listId]/todos/completed/route';
import { getSessionOrUnauthorized } from '@/lib/auth/session';
import { EntityNotFoundError, getDynamoDBDocumentClient } from '@nagiyu/aws';
import { InvalidInputError } from '@nagiyu/common';
import {
  DynamoDBListRepository,
  DynamoDBTodoRepository,
  TodoService,
} from '@nagiyu/share-together-core';
import { ERROR_MESSAGES } from '@/lib/constants/errors';

const mockGetSessionOrUnauthorized = getSessionOrUnauthorized as jest.MockedFunction<
  typeof getSessionOrUnauthorized
>;
const mockGetDynamoDBDocumentClient = getDynamoDBDocumentClient as jest.MockedFunction<
  typeof getDynamoDBDocumentClient
>;
const mockDynamoDBListRepository = DynamoDBListRepository as jest.MockedClass<
  typeof DynamoDBListRepository
>;
(
  jest.requireMock('@nagiyu/share-together-core') as { createListRepository: jest.Mock }
).createListRepository.mockImplementation((...args: unknown[]) =>
  mockDynamoDBListRepository(...args)
);
const mockDynamoDBTodoRepository = DynamoDBTodoRepository as jest.MockedClass<
  typeof DynamoDBTodoRepository
>;
(
  jest.requireMock('@nagiyu/share-together-core') as { createTodoRepository: jest.Mock }
).createTodoRepository.mockImplementation((...args: unknown[]) =>
  mockDynamoDBTodoRepository(...args)
);
const mockTodoService = TodoService as jest.MockedClass<typeof TodoService>;
type SessionOrUnauthorized = Awaited<ReturnType<typeof getSessionOrUnauthorized>>;

describe('/api/lists/[listId]/todos/completed route handlers', () => {
  const mockGetPersonalListById = jest.fn();
  const mockDeleteCompletedTodos = jest.fn();
  const createContext = (listId = 'list-1'): { params: Promise<{ listId: string }> } => ({
    params: Promise.resolve({ listId }),
  });
  const loginAs = (userId: string): void => {
    mockGetSessionOrUnauthorized.mockResolvedValue({
      user: { id: userId },
    } as SessionOrUnauthorized);
  };

  beforeEach(() => {
    process.env.DYNAMODB_TABLE_NAME = 'test-share-together-main';

    mockGetDynamoDBDocumentClient.mockReturnValue({ send: jest.fn() } as ReturnType<
      typeof getDynamoDBDocumentClient
    >);

    mockDynamoDBListRepository.mockImplementation(
      () =>
        ({
          getPersonalListById: mockGetPersonalListById,
        }) as InstanceType<typeof DynamoDBListRepository>
    );
    mockDynamoDBTodoRepository.mockImplementation(
      () => ({}) as InstanceType<typeof DynamoDBTodoRepository>
    );
    mockGetPersonalListById.mockResolvedValue({
      listId: 'list-1',
      userId: 'user-1',
      name: '個人リスト',
      isDefault: true,
      createdAt: 1767225600000,
      updatedAt: 1767225600000,
    });

    mockTodoService.mockImplementation(
      () =>
        ({
          deleteCompletedTodos: mockDeleteCompletedTodos,
        }) as unknown as InstanceType<typeof TodoService>
    );
  });

  afterEach(() => {
    delete process.env.DYNAMODB_TABLE_NAME;
    jest.clearAllMocks();
    // 500 の経路で黙らせた console.error を、後続のテストへ持ち越さない
    jest.restoreAllMocks();
  });

  it('DELETE: 完了済みの ToDo を削除して件数を返す', async () => {
    loginAs('user-1');
    mockDeleteCompletedTodos.mockResolvedValue(2);

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { deletedCount: 2 } });
    expect(mockGetPersonalListById).toHaveBeenCalledWith('user-1', 'list-1');
    expect(mockDeleteCompletedTodos).toHaveBeenCalledWith('list-1');
  });

  it('DELETE: 完了済みが 0 件でも 200 で 0 を返す', async () => {
    loginAs('user-1');
    mockDeleteCompletedTodos.mockResolvedValue(0);

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { deletedCount: 0 } });
  });

  it('DELETE: 未認証の場合はセッションのレスポンスをそのまま返す', async () => {
    const unauthorized = { status: 401 };
    mockGetSessionOrUnauthorized.mockResolvedValue(unauthorized as SessionOrUnauthorized);

    const response = await DELETE({} as Request, createContext());

    expect(response).toBe(unauthorized);
    expect(mockDeleteCompletedTodos).not.toHaveBeenCalled();
  });

  it('DELETE: リスト ID が空の場合は400を返す', async () => {
    loginAs('user-1');

    const response = await DELETE({} as Request, createContext(''));

    expect(response.status).toBe(400);
    expect(mockDeleteCompletedTodos).not.toHaveBeenCalled();
  });

  it('DELETE: アクセス権限がない個人リストの場合は404を返す', async () => {
    loginAs('user-1');
    mockGetPersonalListById.mockResolvedValue(null);

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: 'NOT_FOUND',
      message: ERROR_MESSAGES.NOT_FOUND,
    });
    expect(mockDeleteCompletedTodos).not.toHaveBeenCalled();
  });

  it('DELETE: EntityNotFoundError の場合は404を返す', async () => {
    loginAs('user-1');
    mockDeleteCompletedTodos.mockRejectedValue(new EntityNotFoundError('TodoItem', 'list-1'));

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(404);
  });

  it('DELETE: InvalidInputError の場合は400を返す', async () => {
    loginAs('user-1');
    mockDeleteCompletedTodos.mockRejectedValue(new InvalidInputError('リストIDは必須です'));

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(400);
  });

  it('DELETE: 想定外の Error は500を返す', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    loginAs('user-1');
    mockDeleteCompletedTodos.mockRejectedValue(new Error('ToDoが見つかりません'));

    const response = await DELETE({} as Request, createContext());

    expect(response.status).toBe(500);
  });
});
