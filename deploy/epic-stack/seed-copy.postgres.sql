-- The seed's rows beside the app's tables, for restore.sh (SQLite has seed.db for that).
DROP SCHEMA IF EXISTS seed CASCADE;
CREATE SCHEMA seed;
CREATE TABLE seed."User" AS TABLE public."User"; CREATE TABLE seed."UserImage" AS TABLE public."UserImage"; CREATE TABLE seed."Password" AS TABLE public."Password";
CREATE TABLE seed."Connection" AS TABLE public."Connection"; CREATE TABLE seed."Note" AS TABLE public."Note"; CREATE TABLE seed."NoteImage" AS TABLE public."NoteImage";
CREATE TABLE seed."_RoleToUser" AS TABLE public."_RoleToUser";
