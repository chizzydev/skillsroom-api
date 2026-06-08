declare module "supertest" {
  type TestResponse = {
    status: number;
    body: {
      ok?: boolean;
      error?: {
        code?: string;
        details?: {
          issues?: Array<{ path: string[] }>;
        };
      };
      [key: string]: unknown;
    };
  };

  type TestAgent = {
    get(path: string): Promise<TestResponse>;
  };

  export default function request(app: unknown): TestAgent;
}
