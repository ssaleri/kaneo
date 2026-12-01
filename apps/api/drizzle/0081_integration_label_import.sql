CREATE TABLE "integration_label_import" (
	"integration_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL,
	CONSTRAINT "integration_label_import_integration_id_name_pk" PRIMARY KEY("integration_id","name")
);
--> statement-breakpoint
ALTER TABLE "integration_label_import" ADD CONSTRAINT "integration_label_import_integration_id_integration_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integration"("id") ON DELETE cascade ON UPDATE cascade;