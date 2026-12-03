import { MigrationInterface, QueryRunner } from "typeorm";

export class OrdersActivePostUniqueIndex1796233954284 implements MigrationInterface {
    name = 'OrdersActivePostUniqueIndex1796233954284'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            UPDATE "orders" SET "status" = 'cancelled', "updated_at" = now()
            WHERE "id" IN (
                SELECT "id" FROM (
                    SELECT "id", row_number() OVER (
                        PARTITION BY "post_id" ORDER BY "created_at", "id"
                    ) AS "rn"
                    FROM "orders" WHERE "status" IN ('pending', 'confirmed')
                ) AS "active" WHERE "rn" > 1
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_orders_one_active_per_post" ON "orders" ("post_id") WHERE "status" IN ('pending', 'confirmed')`);
    }

    public async down(): Promise<void> {
        // No-op: the index belongs to InitSchema, and the cancelled
        // duplicates cannot be restored.
    }

}
