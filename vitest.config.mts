import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // "@/..." imports, from tsconfig.json.
    tsconfigPaths: true,
  },
  test: {
    projects: [
      {
        // Fast tests with no database, next to the code they test. The integration
        // project (against myhours_test) is added with the database in step 2.
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          environment: "node",
        },
      },
    ],
  },
});
