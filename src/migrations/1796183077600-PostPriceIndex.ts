import { MigrationInterface, QueryRunner } from "typeorm";

export class PostPriceIndex1796183077600 implements MigrationInterface {
    name = 'PostPriceIndex1796183077600'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE INDEX "IDX_0966e1ec8c9e4cf9adb001578e" ON "posts"  ("price") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_0966e1ec8c9e4cf9adb001578e"`);
    }

}
