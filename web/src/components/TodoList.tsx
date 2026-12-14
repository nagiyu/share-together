'use client';

import { useEffect, useRef, useState } from 'react';
import { List, Paper, Snackbar, Stack, Typography } from '@mui/material';
import { Button, ConfirmDialog } from '@nagiyu/ui';
import { TodoForm } from '@/components/TodoForm';
import { TodoItem } from '@/components/TodoItem';
import type { TodoResponse, TodosResponse } from '@/types';
import type { TodoItem as TodoItemType } from '@/types';

const ERROR_MESSAGES = {
  TODOS_FETCH_FAILED: 'ToDo 一覧取得 API の実行に失敗しました',
  TODO_CREATE_FAILED: 'ToDo 作成 API の実行に失敗しました',
  TODO_CREATE_FAILED_NOTICE: 'ToDoの追加に失敗しました。',
  TODO_UPDATE_FAILED: 'ToDo 更新 API の実行に失敗しました',
  TODO_UPDATE_FAILED_NOTICE: 'ToDoの更新に失敗しました。',
  TODO_DELETE_FAILED: 'ToDo 削除 API の実行に失敗しました',
  TODO_DELETE_FAILED_NOTICE: 'ToDoの削除に失敗しました。',
  COMPLETED_TODOS_DELETE_FAILED: '完了済みToDo一括削除 API の実行に失敗しました',
  COMPLETED_TODOS_DELETE_FAILED_NOTICE: '完了済みのToDoの削除に失敗しました。',
  TODOS_FETCH_FAILED_NOTICE: 'ToDo一覧の取得に失敗しました。',
  GROUP_ID_REQUIRED: 'グループIDが必要です',
} as const;

type TodoListProps = {
  scope?: 'personal' | 'group';
  listId?: string;
  groupId?: string;
};

/** 完了の切り替えで、応答を待っている ToDo ごとの状態。 */
type PendingToggle = {
  /** 押した回数。最後に押した分かを見分ける。 */
  seq: number;
  /** 最後に押して画面に出している値。 */
  desiredCompleted: boolean;
  /** サーバーで最後に確かめた値。最後の送信が失敗したときに戻す先。 */
  confirmedCompleted: boolean;
  /** 押した順に送るための、この送信までの連なり。 */
  queue: Promise<void>;
};

function toDisplayTodo(todo: TodoItemType): Pick<TodoItemType, 'todoId' | 'title' | 'isCompleted'> {
  return {
    todoId: todo.todoId,
    title: todo.title,
    isCompleted: todo.isCompleted,
  };
}

function createTodosApiPath(
  scope: 'personal' | 'group',
  listId: string,
  groupId?: string,
  todoId?: string
) {
  const encodedListId = encodeURIComponent(listId);
  if (scope === 'group') {
    if (!groupId) {
      throw new Error(ERROR_MESSAGES.GROUP_ID_REQUIRED);
    }
    const encodedGroupId = encodeURIComponent(groupId);
    if (!todoId) {
      return `/api/groups/${encodedGroupId}/lists/${encodedListId}/todos`;
    }
    return `/api/groups/${encodedGroupId}/lists/${encodedListId}/todos/${encodeURIComponent(todoId)}`;
  }

  if (!todoId) {
    return `/api/lists/${encodedListId}/todos`;
  }

  return `/api/lists/${encodedListId}/todos/${encodeURIComponent(todoId)}`;
}

function createCompletedTodosApiPath(
  scope: 'personal' | 'group',
  listId: string,
  groupId?: string
) {
  return `${createTodosApiPath(scope, listId, groupId)}/completed`;
}

export function TodoList({ scope = 'personal', listId, groupId }: TodoListProps) {
  const [todos, setTodos] = useState<Array<Pick<TodoItemType, 'todoId' | 'title' | 'isCompleted'>>>(
    []
  );
  // 取得前や取得失敗時に「ToDoはまだありません」と出すと誤解を招くため、取得に成功したかを持つ。
  const [isTodosLoaded, setIsTodosLoaded] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isDeleteCompletedConfirmOpen, setIsDeleteCompletedConfirmOpen] = useState(false);
  const [isDeletingCompleted, setIsDeletingCompleted] = useState(false);
  // 1 件の削除と同じく、確定ボタンの連打で一括削除を 2 回送らないよう ref で判定する。
  const isDeletingCompletedRef = useRef(false);
  const [isDeleting, setIsDeleting] = useState(false);
  // 確定ボタンの連打は再描画より先に届くため、state ではなく ref で送信中を判定する。
  const isDeletingRef = useRef(false);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);
  const fetchControllerRef = useRef<AbortController | null>(null);
  const pendingTogglesRef = useRef(new Map<string, PendingToggle>());

  const fetchTodos = (targetListId: string) => {
    fetchControllerRef.current?.abort();
    const controller = new AbortController();
    fetchControllerRef.current = controller;

    void globalThis
      .fetch(createTodosApiPath(scope, targetListId, groupId), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`status: ${response.status}`);
        }
        return (await response.json()) as TodosResponse;
      })
      .then((result) => {
        // mutation 等で abort 済みになった場合、レスポンスが先に届いていても state は更新しない。
        // これにより GET レスポンスが mutation 後の最新 state を上書きする race を防ぐ。
        if (controller.signal.aborted) {
          return;
        }
        setTodos(result.data.todos.map(toDisplayTodo));
        setIsTodosLoaded(true);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (error instanceof Error && error.name === 'AbortError') {
          return;
        }
        console.error(ERROR_MESSAGES.TODOS_FETCH_FAILED, { error, listId: targetListId });
        setSnackbarMessage(ERROR_MESSAGES.TODOS_FETCH_FAILED_NOTICE);
      })
      .finally(() => {
        if (fetchControllerRef.current === controller) {
          fetchControllerRef.current = null;
        }
      });
  };

  useEffect(() => {
    if (!listId) {
      return;
    }
    if (scope === 'group' && !groupId) {
      return;
    }

    setIsTodosLoaded(false);
    fetchTodos(listId);
    return () => {
      fetchControllerRef.current?.abort();
    };
  }, [groupId, listId, scope]);

  const handleToggleComplete = (todoId: string) => {
    if (!listId || (scope === 'group' && !groupId)) {
      return;
    }

    const targetTodo = todos.find((todo) => todo.todoId === todoId);
    if (!targetTodo) {
      return;
    }

    fetchControllerRef.current?.abort();

    // 応答を待たずに次の値を決めると、素早く 2 回押したときに同じ値を 2 回送ってしまう。
    // 押した時点の画面の値 (送信中なら最後に押した値) から決め、画面にも先に反映する。
    const pendingToggles = pendingTogglesRef.current;
    const pending = pendingToggles.get(todoId) ?? {
      seq: 0,
      desiredCompleted: targetTodo.isCompleted,
      confirmedCompleted: targetTodo.isCompleted,
      queue: Promise.resolve(),
    };
    pendingToggles.set(todoId, pending);
    const nextCompleted = !pending.desiredCompleted;
    const seq = pending.seq + 1;
    pending.seq = seq;
    pending.desiredCompleted = nextCompleted;
    setTodos((prev) =>
      prev.map((todo) => (todo.todoId === todoId ? { ...todo, isCompleted: nextCompleted } : todo))
    );

    // 同じ ToDo への PUT を並行に送ると、届く順が入れ替わってサーバーに古い値が残りうるため、押した順に 1 つずつ送る。
    pending.queue = pending.queue.then(() =>
      globalThis
        .fetch(createTodosApiPath(scope, listId, groupId, todoId), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isCompleted: nextCompleted }),
        })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`status: ${response.status}`);
          }
          const result = (await response.json()) as TodoResponse;
          pending.confirmedCompleted = result.data.isCompleted;
          // 後に押した分が残っているなら、その値を画面に出したままにする。
          if (pending.seq !== seq) {
            return;
          }
          pendingToggles.delete(todoId);
          setTodos((prev) =>
            prev.map((todo) => (todo.todoId === todoId ? toDisplayTodo(result.data) : todo))
          );
        })
        .catch((error: unknown) => {
          console.error(ERROR_MESSAGES.TODO_UPDATE_FAILED, { error, listId, todoId });
          setSnackbarMessage(ERROR_MESSAGES.TODO_UPDATE_FAILED_NOTICE);
          if (pending.seq !== seq) {
            return;
          }
          // 最後の送信が失敗したら、サーバーで最後に確かめた値に戻す。
          pendingToggles.delete(todoId);
          setTodos((prev) =>
            prev.map((todo) =>
              todo.todoId === todoId ? { ...todo, isCompleted: pending.confirmedCompleted } : todo
            )
          );
        })
    );
  };

  const handleDeleteRequest = (todoId: string) => {
    setPendingDeleteId(todoId);
  };

  const handleUpdate = async (todoId: string, title: string): Promise<boolean> => {
    if (!listId || (scope === 'group' && !groupId)) {
      return false;
    }

    fetchControllerRef.current?.abort();
    try {
      const response = await globalThis.fetch(createTodosApiPath(scope, listId, groupId, todoId), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      if (!response.ok) {
        throw new Error(`status: ${response.status}`);
      }
      const result = (await response.json()) as TodoResponse;
      setTodos((prev) =>
        prev.map((todo) => (todo.todoId === todoId ? toDisplayTodo(result.data) : todo))
      );
      setSnackbarMessage('ToDoを更新しました。');
      return true;
    } catch (error: unknown) {
      console.error(ERROR_MESSAGES.TODO_UPDATE_FAILED, { error, listId, todoId });
      setSnackbarMessage(ERROR_MESSAGES.TODO_UPDATE_FAILED_NOTICE);
      return false;
    }
  };

  const handleDeleteConfirm = () => {
    if (isDeletingRef.current || !pendingDeleteId || !listId || (scope === 'group' && !groupId)) {
      return;
    }

    const deleteTargetId = pendingDeleteId;
    isDeletingRef.current = true;
    setIsDeleting(true);
    void globalThis
      .fetch(createTodosApiPath(scope, listId, groupId, deleteTargetId), {
        method: 'DELETE',
      })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`status: ${response.status}`);
        }
        setTodos((prev) => prev.filter((todo) => todo.todoId !== deleteTargetId));
        fetchTodos(listId);
        setSnackbarMessage('ToDoを削除しました。');
      })
      .catch((error: unknown) => {
        console.error(ERROR_MESSAGES.TODO_DELETE_FAILED, {
          error,
          listId,
          todoId: deleteTargetId,
        });
        setSnackbarMessage(ERROR_MESSAGES.TODO_DELETE_FAILED_NOTICE);
      })
      .finally(() => {
        isDeletingRef.current = false;
        setIsDeleting(false);
        setPendingDeleteId(null);
      });
  };

  const handleDeleteCancel = () => {
    if (isDeletingRef.current) {
      return;
    }
    setPendingDeleteId(null);
  };

  const handleDeleteCompletedConfirm = () => {
    if (isDeletingCompletedRef.current || !listId || (scope === 'group' && !groupId)) {
      return;
    }

    isDeletingCompletedRef.current = true;
    setIsDeletingCompleted(true);
    // 削除前に走っている一覧取得が、削除後の一覧を古い内容で上書きしないようにする
    fetchControllerRef.current?.abort();
    void globalThis
      .fetch(createCompletedTodosApiPath(scope, listId, groupId), { method: 'DELETE' })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`status: ${response.status}`);
        }
        fetchTodos(listId);
        setSnackbarMessage('完了済みのToDoを削除しました。');
      })
      .catch((error: unknown) => {
        console.error(ERROR_MESSAGES.COMPLETED_TODOS_DELETE_FAILED, { error, listId });
        setSnackbarMessage(ERROR_MESSAGES.COMPLETED_TODOS_DELETE_FAILED_NOTICE);
      })
      .finally(() => {
        isDeletingCompletedRef.current = false;
        setIsDeletingCompleted(false);
        setIsDeleteCompletedConfirmOpen(false);
      });
  };

  const handleDeleteCompletedCancel = () => {
    if (isDeletingCompletedRef.current) {
      return;
    }
    setIsDeleteCompletedConfirmOpen(false);
  };

  const handleAdd = async (title: string): Promise<boolean> => {
    if (!listId || (scope === 'group' && !groupId)) {
      return false;
    }

    try {
      const response = await globalThis.fetch(createTodosApiPath(scope, listId, groupId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      if (!response.ok) {
        throw new Error(`status: ${response.status}`);
      }
      const result = (await response.json()) as TodoResponse;
      setTodos((prev) => [...prev, toDisplayTodo(result.data)]);
      setSnackbarMessage('ToDoを追加しました。');
      return true;
    } catch (error: unknown) {
      console.error(ERROR_MESSAGES.TODO_CREATE_FAILED, { error, listId });
      setSnackbarMessage(ERROR_MESSAGES.TODO_CREATE_FAILED_NOTICE);
      return false;
    }
  };

  const completedCount = todos.filter((todo) => todo.isCompleted).length;

  return (
    <Paper sx={{ p: 2 }}>
      <Stack spacing={2}>
        <Typography variant="h6" component="h2">
          ToDo
        </Typography>
        <TodoForm onAdd={handleAdd} />
        {isTodosLoaded && todos.length === 0 ? (
          <Typography color="text.secondary">ToDoはまだありません。</Typography>
        ) : null}
        <List disablePadding>
          {todos.map((todo) => (
            <TodoItem
              key={todo.todoId}
              todo={todo}
              onToggleComplete={handleToggleComplete}
              onUpdate={handleUpdate}
              onDelete={handleDeleteRequest}
            />
          ))}
        </List>
        <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
          <Button
            variant="outline"
            color="danger"
            disabled={completedCount === 0}
            onClick={() => setIsDeleteCompletedConfirmOpen(true)}
          >
            完了済みを削除
          </Button>
        </Stack>
      </Stack>
      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="ToDoを削除"
        description="このToDoを削除しますか？"
        loading={isDeleting}
        onConfirm={handleDeleteConfirm}
        onCancel={handleDeleteCancel}
      />
      <ConfirmDialog
        open={isDeleteCompletedConfirmOpen}
        title="完了済みのToDoを削除"
        description={`完了済みのToDo ${completedCount}件を削除しますか？`}
        loading={isDeletingCompleted}
        onConfirm={handleDeleteCompletedConfirm}
        onCancel={handleDeleteCompletedCancel}
      />
      <Snackbar
        open={snackbarMessage !== null}
        autoHideDuration={3000}
        onClose={() => setSnackbarMessage(null)}
        message={snackbarMessage}
      />
    </Paper>
  );
}
