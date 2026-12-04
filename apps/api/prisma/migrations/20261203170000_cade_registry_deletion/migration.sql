BEGIN;

CREATE SEQUENCE cade_activity_code_seq AS bigint;
CREATE SEQUENCE cade_person_code_seq AS bigint;

ALTER TABLE activities ALTER COLUMN activity_code SET DEFAULT ('ACT-'::text || nextval('cade_activity_code_seq'::regclass));
ALTER TABLE people ALTER COLUMN person_code SET DEFAULT ('P-'::text || nextval('cade_person_code_seq'::regclass));
ALTER SEQUENCE cade_activity_code_seq OWNED BY activities.activity_code;
ALTER SEQUENCE cade_person_code_seq OWNED BY people.person_code;

-- Advance past numeric codes already in CADE and those brought in by the legacy import.
CREATE FUNCTION reserve_cade_registry_codes() RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    activity_max bigint;
    person_max bigint;
BEGIN
    SELECT max(code_number)::bigint INTO activity_max
    FROM (SELECT substring(activity_code FROM '^ACT[-.]([0-9]+)$')::numeric AS code_number FROM activities) codes
    WHERE code_number <= 9223372036854775807;
    IF activity_max >= (SELECT last_value FROM cade_activity_code_seq) THEN
        PERFORM setval('cade_activity_code_seq', activity_max);
    END IF;

    SELECT max(code_number)::bigint INTO person_max
    FROM (SELECT substring(person_code FROM '^P[-.]([0-9]+)$')::numeric AS code_number FROM people) codes
    WHERE code_number <= 9223372036854775807;
    IF person_max >= (SELECT last_value FROM cade_person_code_seq) THEN
        PERFORM setval('cade_person_code_seq', person_max);
    END IF;
END;
$$;
SELECT reserve_cade_registry_codes();

ALTER TABLE participations
    DROP CONSTRAINT participations_activity_id_area_fkey,
    DROP CONSTRAINT participations_person_id_area_fkey,
    ADD CONSTRAINT participations_activity_id_area_fkey FOREIGN KEY (activity_id, area) REFERENCES activities(id, area) ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT participations_person_id_area_fkey FOREIGN KEY (person_id, area) REFERENCES people(id, area) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE activity_indicators
    DROP CONSTRAINT activity_indicators_activity_id_area_fkey,
    ADD CONSTRAINT activity_indicators_activity_id_area_fkey FOREIGN KEY (activity_id, area) REFERENCES activities(id, area) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE local_group_memberships
    DROP CONSTRAINT local_group_memberships_person_id_area_fkey,
    ADD CONSTRAINT local_group_memberships_person_id_area_fkey FOREIGN KEY (person_id, area) REFERENCES people(id, area) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE roster_memberships
    DROP CONSTRAINT roster_memberships_person_id_area_fkey,
    ADD CONSTRAINT roster_memberships_person_id_area_fkey FOREIGN KEY (person_id, area) REFERENCES people(id, area) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE manual_roster_memberships
    DROP CONSTRAINT manual_roster_memberships_person_id_area_fkey,
    ADD CONSTRAINT manual_roster_memberships_person_id_area_fkey FOREIGN KEY (person_id, area) REFERENCES people(id, area) ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
