-- Chỉ dùng sau 05-schema.sql trên DB thử nghiệm. Các dữ liệu mẫu được rollback.
BEGIN;
SET LOCAL search_path = elearn, pg_catalog;
DO $checks$
DECLARE
  u uuid := gen_random_uuid(); s uuid := gen_random_uuid();
  c uuid := gen_random_uuid(); v uuid := gen_random_uuid(); sec uuid := gen_random_uuid();
  l uuid := gen_random_uuid(); l2 uuid := gen_random_uuid(); vid uuid := gen_random_uuid();
  j uuid := gen_random_uuid(); cmd uuid := gen_random_uuid(); p uuid := gen_random_uuid();
  h text := repeat('a',64); n integer;
BEGIN
  INSERT INTO users(id,issuer,subject,email,display_name)
    VALUES(u,'issuer',u::text,'owner@example.invalid','Owner'),(s,'issuer',s::text,'s@example.invalid','Student');
  INSERT INTO courses(id,owner_id) VALUES(c,u);
  INSERT INTO course_versions(id,course_id,revision,title) VALUES(v,c,1,'draft');
  BEGIN
    INSERT INTO course_versions(course_id,revision,title) VALUES(c,2,'second');
    RAISE EXCEPTION 'second draft accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO course_reviews(version_id,submitted_by,reviewer_id) VALUES(v,u,u);
    RAISE EXCEPTION 'self review accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO course_sections(id,version_id,title,position) VALUES(sec,v,'S',1);
  INSERT INTO lessons(id,course_id) VALUES(l,c),(l2,c);
  INSERT INTO videos(id,lesson_id,created_by,profile_version) VALUES(vid,l,u,'hls-r1-v1');
  INSERT INTO lesson_versions(course_id,version_id,section_id,lesson_id,video_id,title,position)
    VALUES(c,v,sec,l,vid,'One',1);
  BEGIN
    INSERT INTO lesson_versions(course_id,version_id,section_id,lesson_id,video_id,title,position)
      VALUES(c,v,sec,l2,vid,'Wrong',2);
    RAISE EXCEPTION 'video on wrong lesson';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN
    INSERT INTO upload_sessions(video_id,version_id,initiated_by,bucket,object_key,file_name,
        content_type,size_bytes,part_bytes,file_digest,correlation_id,state,expires_at)
      VALUES(vid,v,u,'test','source','a.mp4','video/mp4',52428800001,5242880,h,p,'CREATING',now());
    RAISE EXCEPTION 'more than 10000 parts accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO video_processing_jobs(id,video_id,profile_version) VALUES(j,vid,'hls-r1-v1');
  BEGIN
    INSERT INTO video_processing_jobs(video_id,profile_version) VALUES(vid,'hls-r1-v1');
    RAISE EXCEPTION 'duplicate logical job';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  INSERT INTO processing_commands(id,job_id,generation) VALUES(cmd,j,1);
  INSERT INTO outbox(topic,dedupe_key,command_id,payload,correlation_id) VALUES('work',cmd::text,cmd,'{}',p);
  INSERT INTO outbox(topic,dedupe_key,command_id,payload,correlation_id) VALUES('work',cmd::text,cmd,'{}',p)
    ON CONFLICT DO NOTHING;
  IF FOUND THEN RAISE EXCEPTION 'duplicate outbox'; END IF;
  INSERT INTO video_processing_attempts(job_id,attempt_no,generation,cycle,pod_uid,state,lease_until,deadline_at,image_digest)
    VALUES(j,1,1,1,p,'RUNNING',now()+interval '90 seconds',now()+interval '1 hour','image');
  INSERT INTO processing_commands(job_id,generation) VALUES(j,2);
  BEGIN
    INSERT INTO video_processing_attempts(job_id,attempt_no,generation,cycle,pod_uid,state,lease_until,deadline_at,image_digest)
      VALUES(j,2,2,1,gen_random_uuid(),'RUNNING',now()+interval '90 seconds',now()+interval '1 hour','image');
    RAISE EXCEPTION 'concurrent attempt accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  UPDATE video_processing_attempts SET state='EXPIRED',finished_at=clock_timestamp() WHERE job_id=j;
  UPDATE video_processing_jobs SET generation=2 WHERE id=j;
  UPDATE video_processing_attempts SET heartbeat_seq=1
    WHERE job_id=j AND attempt_no=1 AND state='RUNNING' AND lease_until>clock_timestamp();
  IF FOUND THEN RAISE EXCEPTION 'stale heartbeat'; END IF;
  INSERT INTO video_processing_attempts(job_id,attempt_no,generation,cycle,pod_uid,state,lease_until,deadline_at,image_digest)
    VALUES(j,2,2,1,gen_random_uuid(),'RUNNING',now()+interval '90 seconds',now()+interval '1 hour','image');
  BEGIN
    UPDATE video_processing_attempts SET state='SUCCEEDED',finished_at=clock_timestamp() WHERE job_id=j AND attempt_no=2;
    RAISE EXCEPTION 'success without report';
  EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO enrollments(user_id,course_id) VALUES(s,c);
  INSERT INTO enrollments(user_id,course_id) VALUES(s,c) ON CONFLICT DO NOTHING;
  IF FOUND THEN RAISE EXCEPTION 'duplicate enrollment'; END IF;
  INSERT INTO lesson_progress(user_id,course_id,lesson_id,video_id,playback_id,last_seq,position_ms,completed_at)
    VALUES(s,c,l,vid,p,5,750000,now());
  UPDATE lesson_progress SET last_seq=6,position_ms=480000
    WHERE user_id=s AND lesson_id=l AND playback_id=p AND last_seq<6;
  UPDATE lesson_progress SET position_ms=900000 WHERE user_id=s AND lesson_id=l AND playback_id=p AND last_seq<4;
  IF FOUND THEN RAISE EXCEPTION 'stale progress'; END IF;
  UPDATE lesson_progress SET playback_id=gen_random_uuid(),last_seq=0 WHERE user_id=s AND lesson_id=l;
  UPDATE lesson_progress SET position_ms=900000 WHERE user_id=s AND lesson_id=l AND playback_id=p AND last_seq<7;
  IF FOUND THEN RAISE EXCEPTION 'stale playback'; END IF;
  SELECT position_ms INTO STRICT n FROM lesson_progress WHERE user_id=s AND lesson_id=l AND completed_at IS NOT NULL;
  IF n<>480000 THEN RAISE EXCEPTION 'intentional rewind lost'; END IF;
END
$checks$;
ROLLBACK;
