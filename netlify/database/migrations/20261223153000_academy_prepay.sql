CREATE TABLE IF NOT EXISTS academy_write_lock (id integer PRIMARY KEY CHECK(id=1));
INSERT INTO academy_write_lock VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS academy_courses (
 id uuid PRIMARY KEY,
 title text NOT NULL,
 track text NOT NULL,
 summary text NOT NULL,
 tuition_won integer NOT NULL CHECK(tuition_won>0),
 seats integer NOT NULL CHECK(seats>=0),
 seats_reserved integer NOT NULL DEFAULT 0 CHECK(seats_reserved>=0),
 photo_key text NOT NULL,
 active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(seats_reserved<=seats)
);
CREATE TABLE IF NOT EXISTS academy_enrollments (
 id uuid PRIMARY KEY,
 lookup_token text NOT NULL UNIQUE,
 course_id uuid NOT NULL REFERENCES academy_courses(id),
 title text NOT NULL,
 applicant_name text NOT NULL,
 phone text NOT NULL,
 tuition_won integer NOT NULL CHECK(tuition_won>0),
 quote_won integer NOT NULL CHECK(quote_won>0),
 schedule_note text,
 status text NOT NULL CHECK(status IN ('awaiting_payment','cancelled')),
 payment_state text NOT NULL DEFAULT 'not_started' CHECK(payment_state='not_started'),
 created_at timestamptz NOT NULL DEFAULT now()
);
