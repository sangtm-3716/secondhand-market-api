import { MigrationInterface, QueryRunner } from "typeorm";

export class OrderIdempotencyKey1796233954285 implements MigrationInterface {
    name = 'OrderIdempotencyKey1796233954285'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "orders" ADD "idempotency_key" text`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_orders_idempotency_key" ON "orders" ("idempotency_key") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."UQ_orders_idempotency_key"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "idempotency_key"`);
    }

}
