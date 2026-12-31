function fixtureId(number) {
  return '02000000-0000-4000-8000-' + String(number).padStart(12, '0');
}

const IDS = Object.freeze({
  admin1: fixtureId(1),
  admin2: fixtureId(2),
  instructor1: fixtureId(3),
  instructor2: fixtureId(4),
  student1: fixtureId(5),
  student2: fixtureId(6),
  locked: fixtureId(7),
  category1: fixtureId(11),
  category2: fixtureId(12),
  category3: fixtureId(13),
  draft1: fixtureId(21),
  draft2: fixtureId(22),
  published: fixtureId(23),
  draftVersion1: fixtureId(31),
  draftVersion2: fixtureId(32),
  publishedVersion: fixtureId(33),
  section: fixtureId(41),
  lesson: fixtureId(51),
});

const CREATED_AT = new Date('2026-01-01T00:00:00Z');

async function insertRows(trx, table, rows, key = ['id']) {
  const result = await trx
    .insertInto(table)
    .values(rows)
    .onConflict((conflict) => conflict.columns(key).doNothing())
    .executeTakeFirstOrThrow();
  if (result.numInsertedOrUpdatedRows === BigInt(rows.length)) return;

  const matches = await trx
    .selectFrom(table)
    .select(key)
    .where((eb) => eb.or(rows.map((row) => eb.and(row))))
    .execute();
  if (matches.length !== rows.length) throw new Error('Sprint 2 fixture conflict in ' + table);
}

async function seedUsers(trx) {
  const roles = {
    admin1: 'ADMIN',
    admin2: 'ADMIN',
    instructor1: 'INSTRUCTOR',
    instructor2: 'INSTRUCTOR',
    student1: 'STUDENT',
    student2: 'STUDENT',
    locked: 'STUDENT',
  };
  const users = Object.keys(roles).map((subject) => ({
    id: IDS[subject],
    issuer: 'https://sprint2.example.test',
    subject,
    email: subject + '@sprint2.example.test',
    display_name: 'Sprint 2 ' + subject,
    status: subject === 'locked' ? 'LOCKED' : 'ACTIVE',
    created_at: CREATED_AT,
  }));
  await insertRows(trx, 'users', users);
  await insertRows(
    trx,
    'user_roles',
    users.map(({ id, subject }) => ({ user_id: id, role_code: roles[subject] })),
    ['user_id', 'role_code'],
  );
}

async function seedCourses(trx) {
  await insertRows(trx, 'course_categories', [
    { id: IDS.category1, slug: 'sprint2-design', name: 'Design', active: true },
    { id: IDS.category2, slug: 'sprint2-science', name: 'Science', active: true },
    { id: IDS.category3, slug: 'sprint2-writing', name: 'Writing', active: true },
  ]);
  await insertRows(trx, 'courses', [
    { id: IDS.draft1, owner_id: IDS.instructor1, created_at: CREATED_AT },
    { id: IDS.draft2, owner_id: IDS.instructor2, created_at: CREATED_AT },
    { id: IDS.published, owner_id: IDS.instructor1, created_at: CREATED_AT },
  ]);
  await insertRows(trx, 'course_versions', [
    {
      id: IDS.draftVersion1,
      course_id: IDS.draft1,
      category_id: IDS.category1,
      revision: 1,
      title: 'Typography',
      state: 'DRAFT',
    },
    {
      id: IDS.draftVersion2,
      course_id: IDS.draft2,
      category_id: IDS.category2,
      revision: 1,
      title: 'Earth science',
      state: 'DRAFT',
    },
    {
      id: IDS.publishedVersion,
      course_id: IDS.published,
      category_id: IDS.category3,
      revision: 1,
      title: 'Technical writing',
      description: 'Learn to write clear instructions.',
      state: 'PUBLISHED',
      published_at: new Date('2026-01-02T00:00:00Z'),
    },
  ]);
}

async function seedCatalogLesson(trx) {
  await insertRows(trx, 'course_sections', [
    { id: IDS.section, version_id: IDS.publishedVersion, title: 'Getting started', position: 1 },
  ]);
  await insertRows(trx, 'lessons', [{ id: IDS.lesson, course_id: IDS.published }]);
  await insertRows(
    trx,
    'lesson_versions',
    [
      {
        course_id: IDS.published,
        version_id: IDS.publishedVersion,
        section_id: IDS.section,
        lesson_id: IDS.lesson,
        title: 'Identify your audience',
        position: 1,
      },
    ],
    ['version_id', 'lesson_id'],
  );
}

export async function seedSprint2(db) {
  await db.transaction().execute(async (trx) => {
    await seedUsers(trx);
    await seedCourses(trx);
    await seedCatalogLesson(trx);
  });
  return IDS;
}
