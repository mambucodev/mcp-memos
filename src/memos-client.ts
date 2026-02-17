/**
 * HTTP client for the Memos v1 REST API.
 */

export interface MemosClientConfig {
  baseUrl: string;
  token: string;
}

export interface Memo {
  name: string;
  state: string;
  creator: string;
  createTime: string;
  updateTime: string;
  displayTime: string;
  content: string;
  visibility: string;
  tags: string[];
  pinned: boolean;
  attachments: Attachment[];
  relations: Relation[];
  reactions: Reaction[];
  property: MemoProperty;
  snippet: string;
}

export interface MemoProperty {
  hasLink: boolean;
  hasTaskList: boolean;
  hasCode: boolean;
  hasIncompleteTasks: boolean;
}

export interface Attachment {
  name: string;
  filename: string;
  type: string;
  size: number;
  createTime: string;
}

export interface Relation {
  memo: string;
  relatedMemo: string;
  type: string;
}

export interface Reaction {
  id: string;
  creator: string;
  contentId: string;
  reactionType: string;
}

export interface ListMemosResponse {
  memos: Memo[];
  nextPageToken: string;
}

export interface Tag {
  name: string;
  creator: string;
}

export interface ListTagsResponse {
  tags: Tag[] | undefined;
  tagAmounts: Record<string, number> | undefined;
}

export interface Resource {
  name: string;
  filename: string;
  type: string;
  size: number;
  createTime: string;
}

export interface ListResourcesResponse {
  resources: Resource[];
}

export interface User {
  name: string;
  role: string;
  username: string;
  email: string;
  nickname: string;
  avatarUrl: string;
  createTime: string;
  updateTime: string;
}

class MemosApiError extends Error {
  constructor(
    public status: number,
    public statusText: string,
    public body: string,
  ) {
    super(`Memos API error ${status} ${statusText}: ${body}`);
    this.name = "MemosApiError";
  }
}

export class MemosClient {
  private baseUrl: string;
  private token: string;

  constructor(config: MemosClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.token = config.token;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}/api/v1${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
    };

    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new MemosApiError(res.status, res.statusText, text);
    }

    const text = await res.text();
    if (!text) return {} as T;
    return JSON.parse(text) as T;
  }

  // ── Memos ──

  async listMemos(params?: {
    filter?: string;
    orderBy?: string;
    pageSize?: number;
    pageToken?: string;
  }): Promise<ListMemosResponse> {
    const query = new URLSearchParams();
    if (params?.filter) query.set("filter", params.filter);
    if (params?.orderBy) query.set("orderBy", params.orderBy);
    if (params?.pageSize) query.set("pageSize", String(params.pageSize));
    if (params?.pageToken) query.set("pageToken", params.pageToken);

    const qs = query.toString();
    return this.request<ListMemosResponse>(
      "GET",
      `/memos${qs ? `?${qs}` : ""}`,
    );
  }

  async getMemo(name: string): Promise<Memo> {
    // name is like "memos/abc123" — we need the path segment after "memos/"
    const id = name.startsWith("memos/") ? name.slice(6) : name;
    return this.request<Memo>("GET", `/memos/${id}`);
  }

  async createMemo(params: {
    content: string;
    visibility?: string;
    pinned?: boolean;
  }): Promise<Memo> {
    return this.request<Memo>("POST", "/memos", params);
  }

  async updateMemo(
    name: string,
    params: {
      content?: string;
      visibility?: string;
      pinned?: boolean;
    },
  ): Promise<Memo> {
    const id = name.startsWith("memos/") ? name.slice(6) : name;
    const paths: string[] = [];
    if (params.content !== undefined) paths.push("content");
    if (params.visibility !== undefined) paths.push("visibility");
    if (params.pinned !== undefined) paths.push("pinned");

    const updateMask = paths.join(",");
    return this.request<Memo>(
      "PATCH",
      `/memos/${id}?updateMask=${updateMask}`,
      params,
    );
  }

  async deleteMemo(name: string): Promise<void> {
    const id = name.startsWith("memos/") ? name.slice(6) : name;
    await this.request<unknown>("DELETE", `/memos/${id}`);
  }

  // ── Tags ──

  async listTags(params?: { filter?: string }): Promise<ListTagsResponse> {
    const query = new URLSearchParams();
    if (params?.filter) query.set("filter", params.filter);
    const qs = query.toString();
    return this.request<ListTagsResponse>(
      "GET",
      `/tags${qs ? `?${qs}` : ""}`,
    );
  }

  // ── Resources ──

  async listResources(): Promise<ListResourcesResponse> {
    return this.request<ListResourcesResponse>("GET", "/resources");
  }

  // ── Comments ──

  async listMemoComments(memoName: string): Promise<ListMemosResponse> {
    const id = memoName.startsWith("memos/") ? memoName.slice(6) : memoName;
    return this.request<ListMemosResponse>(
      "GET",
      `/memos/${id}/comments`,
    );
  }

  async createMemoComment(
    memoName: string,
    params: { content: string; visibility?: string },
  ): Promise<Memo> {
    const id = memoName.startsWith("memos/") ? memoName.slice(6) : memoName;
    return this.request<Memo>("POST", `/memos/${id}/comments`, {
      comment: params,
    });
  }

  // ── User ──

  async getUser(name: string): Promise<User> {
    const id = name.startsWith("users/") ? name.slice(6) : name;
    return this.request<User>("GET", `/users/${id}`);
  }
}
