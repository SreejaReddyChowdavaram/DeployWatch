import mongoose from 'mongoose';
import { Project } from '../models/Project.js';
import { Deployment } from '../models/Deployment.js';
import { AppError, sendSuccess } from '../utils/apiResponse.js';

export const listProjects = async (req, res, next) => {
  try {
    const { provider, search } = req.query;
    const filter = { userId: req.user.id };

    if (provider && ['RENDER', 'VERCEL'].includes(provider.toUpperCase())) {
      filter.provider = provider.toUpperCase();
    }

    if (search && typeof search === 'string' && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { repositoryUrl: { $regex: escaped, $options: 'i' } },
      ];
    }

    const projects = await Project.find(filter).sort({ createdAt: -1 });
    return sendSuccess(res, projects);
  } catch (error) {
    next(error);
  }
};

export const getProjectById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid project ID.', 400, 'INVALID_ID');
    }

    const project = await Project.findOne({ _id: id, userId: req.user.id });
    if (!project) {
      throw new AppError('Project not found.', 404, 'NOT_FOUND');
    }

    return sendSuccess(res, project);
  } catch (error) {
    next(error);
  }
};

export const createProject = async (req, res, next) => {
  try {
    const {
      provider,
      name,
      repositoryUrl,
      branch,
      environment,
      projectUrl,
      externalProjectId,
    } = req.body;

    const project = await Project.create({
      userId: req.user.id,
      provider,
      name,
      repositoryUrl: repositoryUrl || '',
      branch: branch || 'main',
      environment: environment || 'production',
      projectUrl: projectUrl || '',
      externalProjectId: externalProjectId || null,
    });

    return sendSuccess(res, project, 201);
  } catch (error) {
    next(error);
  }
};

export const deleteProject = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError('Invalid project ID.', 400, 'INVALID_ID');
    }

    const deleted = await Project.findOneAndDelete({ _id: id, userId: req.user.id });
    if (!deleted) {
      throw new AppError('Project not found.', 404, 'NOT_FOUND');
    }

    await Deployment.deleteMany({ projectId: id, userId: req.user.id });
    return sendSuccess(res, { deletedId: id });
  } catch (error) {
    next(error);
  }
};
