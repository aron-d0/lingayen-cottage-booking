import { createUser, listUsers, updateUser } from '../services/userService.js';

export async function list(req, res) {
  res.json(await listUsers(req.db, req.valid.query));
}

export async function create(req, res) {
  res.status(201).json({ user: await createUser(req.db, req.valid.body) });
}

export async function update(req, res) {
  res.json({ user: await updateUser(req.db, req.user, req.valid.params.id, req.valid.body, req.sessionToken) });
}
