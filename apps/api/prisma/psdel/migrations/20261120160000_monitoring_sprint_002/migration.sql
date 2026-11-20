ALTER TABLE "monitoring_records"
    DROP CONSTRAINT "monitoring_records_kind_check",
    DROP CONSTRAINT "monitoring_records_parent_check",
    DROP CONSTRAINT "monitoring_records_amount_check",
    ADD CONSTRAINT "monitoring_records_kind_check" CHECK ("kind" IN (
        'gag-project', 'gag-activity', 'gag-person', 'gag-emblematic',
        'education-activity', 'education-person', 'rse-provider', 'rse-investment',
        'rse-project', 'rse-activity', 'rse-beneficiary', 'indicator', 'catalog'
    )),
    ADD CONSTRAINT "monitoring_records_parent_check" CHECK (
        ("parent_id" IS NOT NULL) = ("kind" IN (
            'gag-activity', 'gag-emblematic', 'rse-investment', 'rse-project', 'rse-activity', 'rse-beneficiary'
        )) OR "kind" IN ('gag-person', 'education-person')
    ),
    ADD CONSTRAINT "monitoring_records_amount_check" CHECK (
        ("amount" IS NOT NULL) = ("kind" IN ('rse-investment', 'rse-project', 'rse-activity'))
        AND ("amount" IS NULL OR "amount" >= 0)
    );
