import { type ListRepository, TodoService } from '@nagiyu/share-together-core';
import { withApiErrorReporting } from '@/lib/api-error-reporting';
import { NextResponse } from 'next/server';
import type { DeletedCompletedTodosResponse } from '@/types';
import { getSessionOrUnauthorized } from '@/lib/auth/session';
import { EntityNotFoundError, getDynamoDBDocumentClient } from '@nagiyu/aws';
import { InvalidInputError } from '@nagiyu/common';
import { ERROR_MESSAGES } from '@/lib/constants/errors';
import { createListRepository, createTodoRepository } from '@nagiyu/share-together-core';
import { createValidationErrorResponse, createNotFoundErrorResponse } from '@/lib/api/responses';
import { isNonEmptyString } from '@/lib/api/validation';

interface CompletedTodosRouteParams {
  listId: string;
}

function createServices(): { listRepository: ListRepository; todoService: TodoService } {
  const tableName = process.env.DYNAMODB_TABLE_NAME;
  if (!tableName) {
    throw new Error(ERROR_MESSAGES.DYNAMODB_TABLE_NAME_REQUIRED);
  }

  const docClient =
    process.env.USE_IN_MEMORY_DB === 'true' ? undefined : getDynamoDBDocumentClient();
  const listRepository = createListRepository(docClient, tableName);
  const todoRepository = createTodoRepository(docClient, tableName);
  return {
    listRepository,
    todoService: new TodoService(todoRepository),
  };
}

export const DELETE = withApiErrorReporting(
  'Web API: 完了済みToDo一括削除エラー',
  async (
    _request: Request,
    context: { params: Promise<CompletedTodosRouteParams> }
  ): Promise<Response> => {
    try {
      const sessionOrUnauthorized = await getSessionOrUnauthorized();
      if ('status' in sessionOrUnauthorized) {
        return sessionOrUnauthorized;
      }

      const userId = sessionOrUnauthorized.user.id;
      const { listId } = await context.params;

      if (!isNonEmptyString(userId) || !isNonEmptyString(listId)) {
        return createValidationErrorResponse();
      }

      const { listRepository, todoService } = createServices();
      const existingList = await listRepository.getPersonalListById(userId, listId);
      if (!existingList) {
        return createNotFoundErrorResponse();
      }
      const deletedCount = await todoService.deleteCompletedTodos(listId);
      const response: DeletedCompletedTodosResponse = {
        data: { deletedCount },
      };

      return NextResponse.json(response);
    } catch (error) {
      if (error instanceof InvalidInputError) {
        return createValidationErrorResponse();
      }
      if (error instanceof EntityNotFoundError) {
        return createNotFoundErrorResponse();
      }

      throw error;
    }
  }
);
